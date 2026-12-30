//! Only projector windows receive this policy. The operator keeps normal shell integration.
use tao::{platform::windows::WindowExtWindows, window::Window};
use windows::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, WPARAM},
    UI::{Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass}, WindowsAndMessaging::*},
};

fn style(index: i32, bits: u32) -> u32 {
    if index == GWL_STYLE.0 {
        (bits & !WS_OVERLAPPEDWINDOW.0) | WS_POPUP.0
    } else if index == GWL_EXSTYLE.0 {
        let edges = WS_EX_WINDOWEDGE | WS_EX_CLIENTEDGE | WS_EX_DLGMODALFRAME | WS_EX_STATICEDGE;
        (bits & !(edges | WS_EX_APPWINDOW).0) | WS_EX_TOOLWINDOW.0
    } else {
        bits
    }
}

// Tao recalculates both style words on fullscreen and visibility changes.
// Keep those updates from bringing back the caption or an Explorer taskbar tab.
unsafe extern "system" fn keep_borderless(
    hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM, id: usize, _: usize,
) -> LRESULT {
    // The transparent client must cover even the non-client shadow margins.
    // Otherwise Windows can paint a frame while the monitor is changing.
    if msg == WM_NCCALCSIZE || msg == WM_NCPAINT { return LRESULT(0); }
    if msg == WM_NCACTIVATE { return LRESULT(1); }
    if msg == WM_NCDESTROY {
        let _ = RemoveWindowSubclass(hwnd, Some(keep_borderless), id);
    }
    let result = DefSubclassProc(hwnd, msg, wp, lp);
    if msg == WM_STYLECHANGING && lp.0 != 0 {
        // WM_STYLECHANGING supplies a writable STYLESTRUCT for this call.
        let change = &mut *(lp.0 as *mut STYLESTRUCT);
        change.styleNew = style(wp.0 as i32, change.styleNew);
    }
    result
}

pub fn prepare(window: &Window) -> bool {
    let hwnd = HWND(window.hwnd() as _);
    unsafe {
        if !SetWindowSubclass(hwnd, Some(keep_borderless), 1, 0).as_bool() {
            return false;
        }
        for idx in [GWL_STYLE, GWL_EXSTYLE] {
            let old = GetWindowLongW(hwnd, idx) as u32;
            SetWindowLongW(hwnd, idx, style(idx.0, old) as i32);
        }
        let flags = SWP_NOSIZE | SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED;
        SetWindowPos(hwnd, None, 0, 0, 0, 0, flags).is_ok() && clean(window)
    }
}

pub fn clean(window: &Window) -> bool {
    let hwnd = HWND(window.hwnd() as _);
    [GWL_STYLE, GWL_EXSTYLE].into_iter().all(|idx| {
        let current = unsafe { GetWindowLongW(hwnd, idx) } as u32;
        current == style(idx.0, current)
    })
}
