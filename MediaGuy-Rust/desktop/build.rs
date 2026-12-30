use std::{env,fs,path::PathBuf,process::Command};
fn main() {
    let icon=PathBuf::from("../../AppIcon/windows/icon.ico").canonicalize().unwrap();
    println!("cargo:rerun-if-changed={}",icon.display());
    let out=PathBuf::from(env::var_os("OUT_DIR").unwrap());
    let rc=out.join("app.rc");
    let res=out.join("app.res");
    fs::write(&rc,format!("1 ICON \"{}\"\n",icon.display().to_string().replace('\\',"/"))).unwrap();
    let package=PathBuf::from("../../package.json");
    println!("cargo:rerun-if-changed={}",package.display());
    let text=fs::read_to_string(package).unwrap();
    let version=text.lines().find(|line|line.trim().starts_with("\"version\"")).unwrap().split('"').nth(3).unwrap();
    let numeric=version.replace(".",",");
    let icon_line=fs::read_to_string(&rc).unwrap();
    fs::write(&rc,format!(r#"{icon_line}
1 VERSIONINFO
 FILEVERSION {numeric},0
 PRODUCTVERSION {numeric},0
 FILEOS 0x40004
 FILETYPE 1
BEGIN
 BLOCK "StringFileInfo"
 BEGIN
  BLOCK "040904B0"
  BEGIN
   VALUE "CompanyName", "Positive Developer"
   VALUE "FileDescription", "MediaGuy"
   VALUE "ProductName", "MediaGuy"
   VALUE "OriginalFilename", "MediaGuy.exe"
   VALUE "ProductVersion", "{version}"
   VALUE "FileVersion", "{version}"
  END
 END
 BLOCK "VarFileInfo"
 BEGIN
  VALUE "Translation", 0x409, 1200
 END
END
"#)).unwrap();
    let kits=PathBuf::from(env::var_os("ProgramFiles(x86)").unwrap()).join("Windows Kits/10/bin");
    let compiler=fs::read_dir(kits).unwrap().flatten().map(|d|d.path().join("x64/rc.exe")).filter(|p|p.is_file()).max().unwrap();
    assert!(Command::new(compiler).arg("/nologo").arg("/fo").arg(&res).arg(&rc).status().unwrap().success());
    println!("cargo:rustc-link-arg-bin=mediaguy={}",res.display());
}
