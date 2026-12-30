use serde_json::{Value,json};
use std::{collections::HashMap,time::{Instant,Duration}};

#[derive(Default)]
pub struct Router {
    frames: HashMap<String,(u64,Instant,String)>,
    requests: HashMap<String,Instant>,
    revision: u64,
}
fn valid(id:&str)->bool { !id.is_empty() && id.len()<=200 }
impl Router {
    pub fn route(&mut self, id:u64, msg:&Value, mut send:impl FnMut(u64,Value))->bool {
        let args=&msg["args"];
        let source=args[0].as_str().unwrap_or("");
        match msg["channel"].as_str().unwrap_or("") {
            "media-relay"=>{
                let mut signal=args[0].clone();
                let kind=signal["type"].as_str().unwrap_or("");
                if !valid(signal["sourceId"].as_str().unwrap_or("")) ||
                    !signal["requestId"].as_str().is_some_and(|s|s.len()<=80) ||
                    signal.to_string().len()>65536 {return true}
                let target=if id==1 {
                    if !matches!(kind,"answer"|"unavailable"|"candidate"){return true}
                    match signal["target"].as_u64(){Some(t) if t>1=>t,_=>return true}
                } else {
                    if !matches!(kind,"offer"|"close"|"quality"|"candidate"){return true}
                    if kind=="quality" && !["width","height","fps"].iter().all(|k|signal["quality"][*k].is_number()){return true}
                    1
                };
                signal["from"]=json!(id);
                send(target,json!({"op":"event","channel":"media-relay","args":[signal]}));
            }
            "local-camera-frame-write"=>{
                if id!=1 || !valid(source){return true}
                if args[1].is_null(){self.frames.remove(source);return true}
                let src=args[1].as_str().unwrap_or("");
                let Some(encoded)=src.strip_prefix("data:image/jpeg;base64,") else{return true};
                if encoded.is_empty() || src.len()>1500000 ||
                    !encoded.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'+'|b'/'|b'=')){return true}
                if self.frames.len()>=8 && !self.frames.contains_key(source){
                    if let Some(k)=self.frames.iter().min_by_key(|(_,v)|v.0).map(|(k,_)|k.clone()){self.frames.remove(&k);}
                }
                self.revision+=1;
                self.frames.insert(source.to_owned(),(self.revision,Instant::now(),src.to_owned()));
            }
            "local-camera-frame-read"=>{
                let mut value=Value::Null;
                if id!=1 && valid(source) {
                    self.requests.retain(|_,t|t.elapsed()<Duration::from_millis(500));
                    if self.requests.len()<32 && !self.requests.contains_key(source){
                        self.requests.insert(source.to_owned(),Instant::now());
                        send(1,json!({"op":"event","channel":"local-camera-frame-demand","args":[source]}));
                    }
                    if let Some((revision,time,src))=self.frames.get(source){
                        if args[1]!=*revision && time.elapsed()<Duration::from_secs(3){
                            value=json!({"revision":revision,"src":src});
                        }
                    }
                }
                send(id,json!({"op":"reply","request":msg["request"],"value":value}));
            }
            _=>return false
        }
        true
    }
}
#[cfg(test)]
mod tests{
 use super::*;
 #[test]fn only_newest_frame(){
    let mut r=Router::default();
    for n in 0..20{r.route(1,&json!({"channel":"local-camera-frame-write","args":["phone",format!("data:image/jpeg;base64,AA{n}")]}),|_,_|{});}
    let mut seen=vec![];
    for since in [0,20]{r.route(2,&json!({"channel":"local-camera-frame-read","args":["phone",since]}),|id,v|if id==2{seen.push(v)});}
    assert_eq!(seen[0]["value"]["revision"],20);
    assert!(seen[1]["value"].is_null());
    assert_eq!(r.frames.len(),1);
 }
 #[test]
 fn fallback_storage_stays_bounded_under_camera_churn() {
    let mut router = Router::default();
    for revision in 1..=100_000u64 {
        let source = format!("camera-{}", revision % 64);
        let write = json!({"channel":"local-camera-frame-write","args":[source,"data:image/jpeg;base64,AAAA"]});
        assert!(router.route(1, &write, |_,_| {}));
        let read = json!({"channel":"local-camera-frame-read","args":[source,0]});
        let mut received = false;
        router.route(2, &read, |target,reply| {
            if target == 2 {
                assert_eq!(reply["value"]["revision"], revision);
                received = true;
            }
        });
        assert!(received);
        assert!(router.frames.len() <= 8 && router.requests.len() <= 32);
    }
 }
 #[test]
 fn disconnected_camera_never_replays_old_pixels() {
    let mut router = Router::default();
    let write = json!({"channel":"local-camera-frame-write","args":["camera","data:image/jpeg;base64,AAAA"]});
    let read = json!({"channel":"local-camera-frame-read","args":["camera",0]});
    router.route(1, &write, |_,_| {});
    router.frames.get_mut("camera").unwrap().1 -= Duration::from_secs(4);
    router.route(2, &read, |target,reply| {
        if target == 2 { assert!(reply["value"].is_null()); }
    });
    router.route(1, &write, |_,_| {});
    router.route(1, &json!({"channel":"local-camera-frame-write","args":["camera",null]}), |_,_| {});
    assert!(router.frames.is_empty());
 }
 #[test]fn route_phone_signaling(){
    let mut r=Router::default();
    let mut seen=vec![];
    for (id,kind) in [(3,"offer"),(1,"answer"),(3,"answer"),(1,"offer")]{
        r.route(id,&json!({"channel":"media-relay","args":[{"type":kind,"target":3,"from":99,"requestId":"test","sourceId":"phone"}]}),
        |target,m|seen.push((target,m["args"][0]["from"].as_u64().unwrap())));
    }
    assert_eq!(seen,vec![(1,3),(3,1)]);
 }
}
