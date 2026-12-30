use std::{borrow::Cow,io::{Read,Seek,SeekFrom},path::Path,fs::File};
use wry::http::{Request,Response};
type Reply=Response<Cow<'static,[u8]>>;
pub fn media(root:&Path,name:&str,req:&Request<Vec<u8>>)->Option<Reply>{
    let (id,ext)=name.split_once('.')?;
    if id.len()!=36 || !id.bytes().all(|b|b.is_ascii_hexdigit()||b==b'-'){return None}
    let mime=match ext{
        "mp4"|"m4v"=>"video/mp4","webm"=>"video/webm","mov"=>"video/quicktime","ogg"=>"video/ogg",
        "jpg"|"jpeg"=>"image/jpeg","webp"=>"image/webp","bmp"=>"image/bmp","gif"=>"image/gif","png"=>"image/png",_=>return None
    };
    let root=root.canonicalize().ok()?;
    let path=root.join(name).canonicalize().ok()?;
    if !path.starts_with(root){return None}
    let mut file=File::open(path).ok()?;
    let size=file.metadata().ok()?.len();
    if size==0{return None}
    let mut response=Response::builder().header("Accept-Ranges","bytes").header("Content-Type",mime)
        .header("X-Content-Type-Options","nosniff").header("Cache-Control","no-store");
    let mut bytes=vec![];
    if let Some(range)=req.headers().get("range"){
        let (a,b)=range.to_str().ok()?.strip_prefix("bytes=")?.split_once('-')?;
        let start=if a.is_empty(){size.saturating_sub(b.parse().ok()?)}else{a.parse().ok()?};
        let end=if b.is_empty()||a.is_empty(){size-1}else{b.parse::<u64>().ok()?.min(size-1)};
        if start>end{return response.status(416).header("Content-Range",format!("bytes */{size}")).body(Cow::Owned(bytes)).ok()}
        let end=end.min(start+2*1024*1024-1);
        file.seek(SeekFrom::Start(start)).ok()?;
        file.take(end-start+1).read_to_end(&mut bytes).ok()?;
        response=response.status(206).header("Content-Range",format!("bytes {start}-{end}/{size}"));
    }else if req.method()=="HEAD"{
        return response.header("Content-Length",size).body(Cow::Owned(bytes)).ok()
    }else if size<=32*1024*1024{file.read_to_end(&mut bytes).ok()?;}else{return None}
    response.header("Content-Length",bytes.len()).body(Cow::Owned(bytes)).ok()
}
