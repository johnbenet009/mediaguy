use std::{env, io, process::{Command, ExitCode}};

fn main() -> io::Result<ExitCode> {
    let exe = env::current_exe()?;
    let root = exe.ancestors().nth(3).ok_or_else(|| io::Error::other("Missing lab directory"))?;
    let check = env::args().any(|arg| arg == "--check");
    let hardware = !env::args().any(|arg| arg == "--software")
        && Command::new(root.join("probe.exe")).status().is_ok_and(|s| s.success());
    if !hardware {
        eprintln!("Using software rendering. Lite is the default unless a profile is saved.");
    }
    let app = root.join("app");
    let electron = root.join("../node_modules/electron/dist/electron.exe");
    if !app.join("public/index.html").is_file() || !electron.is_file() {
        return Err(io::Error::new(io::ErrorKind::NotFound, "Missing app or Electron. Run npm run build in MediaGuy-Rust and check parent dependencies."));
    }
    if check {
        return Ok(if hardware { ExitCode::SUCCESS } else { ExitCode::FAILURE });
    }
    let mut child = Command::new(electron);
    child.current_dir(root).env("MEDIAGUY_SOFTWARE", if hardware {"0"} else {"1"});
    if !hardware { child.arg("--disable-gpu"); }
    let status = child.arg(app).status()?;
    Ok(if status.success() { ExitCode::SUCCESS } else { ExitCode::FAILURE })
}

