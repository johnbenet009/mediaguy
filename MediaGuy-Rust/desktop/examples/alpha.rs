#[path="../src/projection.rs"]
mod projection;
// Visible Windows compositor regression test. Run with or without --software.
use tao::{
    dpi::{PhysicalPosition, PhysicalSize},
    event::Event, event_loop::{ControlFlow, EventLoop},
    platform::windows::{WindowExtWindows,WindowBuilderExtWindows}, window::WindowBuilder,
};
use wry::{WebViewBuilder, WebViewBuilderExtWindows};

#[link(name="user32")]
extern "system" {
    fn GetDC(w: isize) -> isize;
    fn ReleaseDC(w: isize, d: isize) -> i32;
    fn SetWindowPos(w: isize, after: isize, x: i32, y: i32, cx: i32, cy: i32, flags: u32) -> i32;
}
#[link(name="gdi32")]
extern "system" {
    fn GetPixel(d: isize, x: i32, y: i32) -> u32;
}

fn main() {
    std::env::set_var("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", "00000000");
    let el = EventLoop::new();
    let args = if std::env::args().any(|a| a=="--software") { "--disable-gpu" } else { "" };
    let make = |width: u32| WindowBuilder::new()
        .with_decorations(false).with_always_on_top(true)
        .with_position(PhysicalPosition::new(80,80))
        .with_inner_size(PhysicalSize::new(width,120u32));
    let back = make(360).build(&el).unwrap();
    let bg = WebViewBuilder::new().with_additional_browser_args(args)
        .with_html("<body style='background:#2060a0'>").build(&back).unwrap();
    let front = make(280).with_title("").with_visible(false).with_resizable(false).with_skip_taskbar(true).with_transparent(true).with_background_color((0,0,0,0))
        .build(&el).unwrap();
    assert!(projection::prepare(&front));
    front.set_visible(true);
    front.set_visible(false);
    front.set_visible(true);
    unsafe { SetWindowPos(front.hwnd() as isize,-1,0,0,0,0,3); }
    let fg = WebViewBuilder::new().with_additional_browser_args(args)
        .with_transparent(true)
        .with_html("<body style='margin:0'><div style='width:40%;height:100vh;background:red'></div><div style='position:absolute;top:0;left:40%;width:25%;height:100vh;background:#00000080'></div>")
        .build(&front).unwrap();
    let proxy = el.create_proxy();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(3));
        let _ = proxy.send_event(());
    });
    el.run(move |event,_,flow| {
        let _keep_alive = (&bg,&back,&fg);
        *flow = ControlFlow::Wait;
        if let Event::UserEvent(()) = event {
            let p = front.inner_position().unwrap();
            let (red,blue,control,tint) = unsafe {
                let d = GetDC(0);
                let pixel = |x| GetPixel(d,p.x+x,p.y+40);
                let samples = (pixel(40),pixel(220),pixel(320),pixel(155));
                ReleaseDC(0,d);
                samples
            };
            println!("foreground {red:x} through window {blue:x} control {control:x} half black {tint:x}");
            let matches = |c:u32| [0,8,16].iter().all(|shift|
                ((c>>*shift)&255u32).abs_diff((0xa06020u32>>*shift)&255u32)<=3);
            println!("borderless tool window {} client {:?} outer {:?}",projection::clean(&front),front.inner_size(),front.outer_size());
            let shaded = [0,8,16].iter().all(|shift|
                ((tint>>*shift)&255u32).abs_diff(((control>>*shift)&255u32)/2)<=3);
            let ok = shaded && projection::clean(&front) && front.inner_size()==front.outer_size() && red==255 && matches(blue) && matches(control);
            *flow = ControlFlow::ExitWithCode(if ok {0} else {1});
        }
    });
}

