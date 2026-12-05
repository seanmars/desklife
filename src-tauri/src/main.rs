// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    desklife_lib::desktop::ensure_dpi_awareness();
    desklife_lib::run();
}
