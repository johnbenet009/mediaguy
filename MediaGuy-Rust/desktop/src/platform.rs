use windows::{core::{PCWSTR,HSTRING},Win32::{System::Com::*,UI::{Shell::*,WindowsAndMessaging::SW_SHOWNORMAL}}};
use std::io::{Read,Write};

fn choose(flags:u32)->windows::core::Result<Vec<String>>{
    unsafe{
        CoInitializeEx(None,COINIT_APARTMENTTHREADED).ok()?;
        let dialog:IFileOpenDialog=CoCreateInstance(&FileOpenDialog,None,CLSCTX_INPROC_SERVER)?;
        let mut mode=dialog.GetOptions()?|FOS_FORCEFILESYSTEM;
        if flags==1{mode|=FOS_PICKFOLDERS}else if flags==2{mode|=FOS_ALLOWMULTISELECT}
        dialog.SetOptions(mode)?;
        if dialog.Show(None).is_err(){return Ok(vec![])}
        let list=dialog.GetResults()?;
        let mut result=vec![];
        for i in 0..list.GetCount()?{
            let path=list.GetItemAt(i)?.GetDisplayName(SIGDN_FILESYSPATH)?;
            let value=path.to_string();
            CoTaskMemFree(Some(path.0.cast()));
            result.push(value?);
        }
        Ok(result)
    }
}
#[repr(C)]
struct Blob {len:u32,ptr:*mut u8}
#[link(name="crypt32")]
extern "system" {
    fn CryptProtectData(src:*const Blob,desc:*const u16,entropy:*const Blob,reserved:usize,prompt:usize,flags:u32,out:*mut Blob)->i32;
    fn CryptUnprotectData(src:*const Blob,desc:*mut *mut u16,entropy:*const Blob,reserved:usize,prompt:usize,flags:u32,out:*mut Blob)->i32;
}
#[link(name="kernel32")]
extern "system" {fn LocalFree(block:*mut u8)->usize;}
fn protect(decrypt:bool,bytes:&mut [u8])->std::io::Result<Vec<u8>>{
    let input=Blob{len:bytes.len() as u32,ptr:bytes.as_mut_ptr()};
    let mut out=Blob{len:0,ptr:std::ptr::null_mut()};
    unsafe{
        let ok=if decrypt{CryptUnprotectData(&input,std::ptr::null_mut(),std::ptr::null(),0,0,1,&mut out)}
        else{CryptProtectData(&input,std::ptr::null(),std::ptr::null(),0,0,1,&mut out)};
        if ok==0{return Err(std::io::Error::last_os_error())}
        let value=if out.len==0{vec![]}else{std::slice::from_raw_parts(out.ptr,out.len as usize).to_vec()};
        LocalFree(out.ptr);
        Ok(value)
    }
}
pub fn helper()->bool{
    match std::env::args().nth(1).as_deref(){
        Some("--pick")=>{
            let flags=std::env::args().nth(2).unwrap().parse().unwrap();
            println!("{}",serde_json::to_string(&choose(flags).unwrap()).unwrap());
        }
        Some("--open-url")=>{
            let url=std::env::args().nth(2).unwrap();
            if url.starts_with("https://")||url.starts_with("http://"){
                unsafe{ShellExecuteW(None,&HSTRING::from("open"),&HSTRING::from(url),PCWSTR::null(),PCWSTR::null(),SW_SHOWNORMAL);}
            }
        }
        Some(mode @ ("--seal"|"--unseal"))=>{
            let mut input=vec![];
            std::io::stdin().take(1048576).read_to_end(&mut input).unwrap();
            let result=protect(mode=="--unseal",&mut input).expect("Windows credential storage unavailable");
            std::io::stdout().write_all(&result).unwrap();
        }
        _=>return false
    }
    true
}
#[test]
fn windows_storage_round_trip(){
    let mut sealed=protect(false,&mut b"sample".to_vec()).unwrap();
    assert_ne!(sealed,b"sample");
    assert_eq!(protect(true,&mut sealed).unwrap(),b"sample");
}
pub fn keep_display_on(){
    #[link(name="kernel32")]
    extern "system"{fn SetThreadExecutionState(flags:u32)->u32;}
    unsafe{SetThreadExecutionState(0x80000003);}
}
