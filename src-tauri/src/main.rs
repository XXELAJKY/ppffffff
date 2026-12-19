// Na Windows v release režime nezobrazovať konzolové okno.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    via_imagia_lib::run()
}
