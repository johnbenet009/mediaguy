#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::os::windows::process::CommandExt;
use tao::{window::Icon,platform::windows::{IconExtWindows,WindowBuilderExtWindows}};
mod projection; mod files; mod media; mod platform;
use serde_json::{json,Value};
use std::{borrow::Cow,collections::HashMap,env,fs,io::{BufRead,BufReader,Write},path::{Path,PathBuf},process::{Command,Stdio},sync::mpsc,thread,time::Duration};
use tao::{dpi::{PhysicalPosition,PhysicalSize},event::{Event,WindowEvent},event_loop::{ControlFlow,EventLoopBuilder,EventLoopWindowTarget},window::{Window,WindowBuilder,Fullscreen}};
use wry::{http::Response,WebContext,WebView,WebViewBuilder,WebViewBuilderExtWindows};
enum Msg { Service(Value), Ui(u64,Value), Poll, Exit }
type Target=EventLoopWindowTarget<Msg>;
struct Surface { view: WebView, window: Window, stage: bool }
fn screens(t:&Target)->Value{
    let primary=t.primary_monitor();
    let list:Vec<_>=t.available_monitors().enumerate().map(|(i,m)|{
        let p=m.position();let s=m.size();
        json!({"id":i+1,"primary":Some(&m)==primary.as_ref(),"label":m.name(),
        "workAreaSize":{"width":s.width,"height":s.height},
        "bounds":{"x":p.x,"y":p.y,"width":s.width,"height":s.height}})
    }).collect();
    json!({"op":"screens","screens":list})
}
fn resource(root:&Path,path:&str)->Response<Cow<'static,[u8]>>{
    let file=root.join(path.trim_start_matches('/'));
    let mime=match file.extension().and_then(|s|s.to_str()).unwrap_or(""){
        "html"=>"text/html; charset=utf-8","js"=>"text/javascript","css"=>"text/css",
        "json"=>"application/json","wasm"=>"application/wasm","png"=>"image/png","jpg"=>"image/jpeg",
        "svg"=>"image/svg+xml","woff2"=>"font/woff2","ico"=>"image/x-icon","webp"=>"image/webp",
        "sqlite"=>"application/octet-stream","txt"=>"text/plain",_=>""
    };
    if !mime.is_empty() && !path.contains([':', '\\','%']) {
        if let Ok(real)=file.canonicalize(){
            if real.starts_with(root) && real.is_file(){
                if let Ok(data)=fs::read(real){
                    return Response::builder().header("Content-Type",mime).body(Cow::Owned(data)).unwrap()
                }
            }
        }
    }
    Response::builder().status(404).body(Cow::Owned(vec![])).unwrap()
}
fn pos(m:&Value)->PhysicalPosition<i32>{
    PhysicalPosition::new(m["bounds"]["x"].as_i64().unwrap_or(0) as i32,m["bounds"]["y"].as_i64().unwrap_or(0) as i32)
}
fn main(){
    if platform::helper(){return}
    let exe=env::current_exe().unwrap();
    let dir=exe.parent().unwrap();
    let root=if dir.join("app/bridge.js").is_file(){dir.to_owned()}else{exe.ancestors().nth(4).unwrap().to_owned()};
    let node=if root.join("runtime/node.exe").exists(){root.join("runtime/node.exe")}else{PathBuf::from("node.exe")};
    let smoke=env::args().any(|a|a=="--smoke");
    let data=if smoke{env::temp_dir().join("MediaGuyNative-Desktop-Test")}else{PathBuf::from(env::var_os("LOCALAPPDATA").unwrap()).join("MediaGuyNative")};
    fs::create_dir_all(&data).unwrap();
    let lock=fs::OpenOptions::new().create(true).truncate(false).read(true).write(true).open(data.join("running.lock")).unwrap();
    if lock.try_lock().is_err(){eprintln!("MediaGuy is already running.");std::process::exit(1);}
    if !smoke{platform::keep_display_on();}
    let assets=root.join("app/public").canonicalize().expect("Run build first");
    let software=env::args().any(|a|a=="--software");
    let mut script=format!("window.__mgSoftware={};",software)+&fs::read_to_string(root.join("app/bridge.js")).unwrap();
    let test_seconds=if smoke && env::args().any(|a|a=="--soak"){180}else{30};
    if smoke {script.push_str(&format!("window.__mgTestSeconds={};",test_seconds));script.push_str(&fs::read_to_string(root.join("desktop/smoke.js")).unwrap());}
    // Keep the WebView2 surface clear before its first navigation paints.
    env::set_var("WEBVIEW2_DEFAULT_BACKGROUND_COLOR","00000000");
    let event_loop=EventLoopBuilder::<Msg>::with_user_event().build();
    let proxy=event_loop.create_proxy();
    let mut context=WebContext::new(Some(data.join("web")));
    let runtime_path=env::join_paths(std::iter::once(root.join("runtime")).chain(env::split_paths(&env::var_os("PATH").unwrap_or_default()))).unwrap();
    let mut child=Command::new(node).creation_flags(0x08000000).env("PATH",runtime_path).env("MG_NATIVE",&exe).current_dir(&root).arg("desktop/services.cjs")
        .env("MG_DATA",&data).env("MG_SMOKE",if smoke{"1"}else{"0"})
        .stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().expect("Node 26 required");
    let mut input=child.stdin.take().unwrap();
    let output=child.stdout.take().unwrap();
    let (tx,rx)=mpsc::sync_channel::<Value>(128);
    thread::spawn(move||for v in rx{if writeln!(input,"{}",v).is_err(){break}});
    let reader=proxy.clone();
    thread::spawn(move||{
        for line in BufReader::new(output).lines().map_while(Result::ok){
            if let Ok(v)=serde_json::from_str(&line){if reader.send_event(Msg::Service(v)).is_err(){return}}
        }
        let _=reader.send_event(Msg::Exit);
    });
    let timer=proxy.clone();
    thread::spawn(move||loop{thread::sleep(Duration::from_secs(2));if timer.send_event(Msg::Poll).is_err(){break}});
    let mut last=screens(&event_loop);
    if smoke{last["screens"].as_array_mut().unwrap().push(json!({"id":987,"primary":false,"label":"Simulated output","bounds":{"x":12000,"y":0,"width":1280,"height":720},"workAreaSize":{"width":1280,"height":720}}));}tx.send(last.clone()).unwrap();
    let mut views:HashMap<u64,Surface>=HashMap::new();
    let mut ticks=0;
    let mut router=media::Router::default();
    event_loop.run(move|event,target,flow|{
        let _keep_lock=&lock;
        *flow=ControlFlow::Wait;
        match event{
            Event::UserEvent(Msg::Exit)=>{*flow=ControlFlow::Exit;},
            Event::UserEvent(Msg::Poll)=>{
                ticks+=1;
                if smoke && ticks>(test_seconds+60)/2 {eprintln!("Smoke timeout");*flow=ControlFlow::ExitWithCode(1);}
                let next=screens(target);
                if !smoke && next!=last {
                    if let Some((&id,_))=views.iter().find(|(_,s)|s.stage){
                        if let Some(stage)=views.get(&id){stage.window.set_visible(false);}
                        let _=tx.send(json!({"op":"close","id":id}));
                    }
                    last=next;let _=tx.send(last.clone());
                }
            }
            Event::WindowEvent{window_id,event,..}=>{
                if let Some((&id,_))=views.iter().find(|(_,s)|s.window.id()==window_id){
                    match event{
                        WindowEvent::CloseRequested=>{let _=tx.send(json!({"op":"close","id":id}));},
                        WindowEvent::Focused(f)=>{let _=tx.send(json!({"op":"focused","id":id,"focused":f}));},
                        _=>()
                    }
                }
            }
            Event::UserEvent(Msg::Ui(id,mut m))=>{
                let Some(s)=views.get(&id) else{return};
                match m["op"].as_str().unwrap_or(""){
                    "drag"=>{let _=s.window.drag_window();},
                    "smoke" if smoke=>{println!("SMOKE {}",m);if m["error"].is_string(){*flow=ControlFlow::ExitWithCode(1);}let _=tx.send(json!({"op":"close","id":1}));},
                    "invoke"|"send"|"loaded"=>{
                        m["id"]=json!(id);
                        if !router.route(id,&m,|target,payload|{
                            if let Some(dst)=views.get(&target){
                                let _=dst.view.evaluate_script(&format!("window.__mgReceive?.({})",payload));
                            }
                        }){let _=tx.send(m);}
                    },_=>()
                }
            }
            Event::UserEvent(Msg::Service(m))=>{
                let id=m["id"].as_u64().unwrap_or(0);
                let op=m["op"].as_str().unwrap_or("");
                match op{
                    "open"=>{
                        let b=&m["bounds"];
                        let stage=m["hash"]=="#/confidence";
                        let full=m["full"]==true || stage;
                        let test=m["test"].is_string();
                        let monitor=target.available_monitors().find(|d|d.position()==pos(&m));
                        if full && !smoke && ((stage && target.available_monitors().count()<3) || monitor.is_none() || monitor==target.primary_monitor()){
                            let _=tx.send(json!({"op":"close","id":id}));return
                        }
                        let mut builder=WindowBuilder::new().with_title(if full {""} else {m["title"].as_str().unwrap_or("MediaGuy")})
                            .with_skip_taskbar(full).with_resizable(!full)
                            .with_window_icon(Icon::from_resource(1,Some(PhysicalSize::new(32,32))).ok())
                            .with_taskbar_icon(Icon::from_resource(1,Some(PhysicalSize::new(64,64))).ok())
                            .with_transparent(full && !test).with_always_on_top(test || stage)
                            .with_decorations(!full && id!=1).with_visible(!smoke && !full)
                            .with_inner_size(PhysicalSize::new(b["width"].as_u64().unwrap_or(1280) as u32,b["height"].as_u64().unwrap_or(720) as u32));
                        // Clear the native client area too. A transparent WebView over the
                        // default Win32 backing surface can still composite as white.
                        if full && !test {builder=builder.with_background_color((0,0,0,0));}
                        if full && !smoke{builder=builder.with_position(pos(&m)).with_fullscreen(Some(Fullscreen::Borderless(monitor)));}
                        let window=builder.build(target).unwrap();
                        if full {
                            if !projection::prepare(&window) {
                                eprintln!("Could not create a borderless projection window");
                                let _=tx.send(json!({"op":"close","id":id}));
                                return;
                            }
                            if !smoke { window.set_visible(true); }
                        }
                        if test {
                            let heading=if m["test"]=="timer"{"Timer"}else{"Bible &amp; Songs"};
                            let html=format!(r#"<!doctype html><meta charset=utf-8><style>body{{margin:0;display:grid;place-content:center;height:100vh;background:#081426;color:#fff;text-align:center;font:600 4vh Segoe UI}}b{{font-size:12vh}}span{{color:#58dbcf}}</style><span>MEDIAGUY / DISPLAY {}</span><b>{}</b>Screen assignment test<script>onkeydown=e=>{{if(e.key==='Escape')window.ipc.postMessage('close')}}</script>"#,m["display"].as_u64().unwrap_or(0),heading);
                            let ready=proxy.clone();
                            let close=tx.clone();
                            let args=if software{"--disable-gpu --autoplay-policy=no-user-gesture-required"}else{"--autoplay-policy=no-user-gesture-required"};
                            let result=WebViewBuilder::new_with_web_context(&mut context)
                                .with_additional_browser_args(if smoke {format!("--use-fake-device-for-media-stream --use-fake-ui-for-media-stream {}",args)}else{args.to_owned()})
                                .with_html(html)
                                .with_ipc_handler(move |_|{let _=close.send(json!({"op":"close","id":id}));})
                                .with_on_page_load_handler(move |event,_|if matches!(event,wry::PageLoadEvent::Finished){
                                    let _=ready.send_event(Msg::Ui(id,json!({"op":"loaded"})));
                                }).build(&window);
                            match result{
                                Ok(view)=>{views.insert(id,Surface{view,window,stage});},
                                Err(err)=>{eprintln!("Screen test failed: {err}");let _=tx.send(json!({"op":"close","id":id}));}
                            }
                            return
                        }
                        let media=data.join("camera-media");let folder=assets.clone();let ui=proxy.clone();let loaded=proxy.clone();
                        let args=if smoke{"--use-fake-device-for-media-stream --use-fake-ui-for-media-stream --autoplay-policy=no-user-gesture-required"}else if software{"--disable-gpu --autoplay-policy=no-user-gesture-required"}else{"--autoplay-policy=no-user-gesture-required"};
                        let view=WebViewBuilder::new_with_web_context(&mut context)
                            .with_transparent(full).with_https_scheme(true).with_additional_browser_args(if software && smoke{format!("{} --disable-gpu",args)}else{args.to_owned()})
                            .with_custom_protocol("mg".into(),move|_,req|{
                                let path=req.uri().path();
                                if let Some(name)=path.strip_prefix("/media/"){
                                    if let Some(response)=files::media(&media,name,&req){return response}
                                }
                                resource(&folder,path)
                            })
                            .with_initialization_script(&script)
                            .with_navigation_handler(|url|url.starts_with("https://mg.localhost/index.html"))
                            .with_new_window_req_handler(|_,_|wry::NewWindowResponse::Deny)
                            .with_ipc_handler(move|req|{
                                if req.uri().host()!=Some("mg.localhost"){return}
                                if let Ok(m)=serde_json::from_str(req.body()){let _=ui.send_event(Msg::Ui(id,m));}
                            })
                            .with_on_page_load_handler(move|event,_|if matches!(event,wry::PageLoadEvent::Finished){
                                let _=loaded.send_event(Msg::Ui(id,json!({"op":"loaded"})));
                            })
                            .with_url(format!("mg://localhost/index.html{}",m["hash"].as_str().unwrap_or("")))
                            .build(&window).expect("Install Microsoft Edge WebView2 Runtime");
                        views.insert(id,Surface{view,window,stage});
                    }
                    "close"=>{views.remove(&id);},
                    "quit"=>*flow=ControlFlow::Exit,
                    _=>if let Some(s)=views.get(&id){
                        match op{
                            "reply"|"event"=>{let _=s.view.evaluate_script(&format!("window.__mgReceive?.({})",m));},
                            "maximize"|"unmaximize"=>s.window.set_maximized(op=="maximize"),
                            "show"|"minimize"=>s.window.set_minimized(op=="minimize"),
                            "focus"=>s.window.set_focus(),
                            "reload"=>{let _=s.view.reload();},
                            "bounds"=>s.window.set_outer_position(pos(&m)),
                            "full"=>s.window.set_fullscreen(if m["full"]==true{Some(Fullscreen::Borderless(s.window.current_monitor()))}else{None}),
                            _=>()
                        }
                    }
                }
            }
            _=>()
        }
    })
}





