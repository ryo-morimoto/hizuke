use chrono::{Datelike, Local, TimeZone};
use whichtime::WhichTime;

fn esc(s: &str) -> String { s.replace('\\', "\\\\").replace('"', "\\\"") }

fn main() {
    let tsv = std::fs::read_to_string(&std::env::var("CORPUS").unwrap_or("../../corpus/main.tsv".into())).unwrap();
    let p = WhichTime::new();
    let mut out = Vec::new();
    for line in tsv.lines().skip(1) {
        let f: Vec<&str> = line.split('\t').collect();
        let id = f[0];
        let input = f[1];
        let base = f.get(2).copied().unwrap_or("");
        let (y, m, d) = if base.is_empty() { (2026, 12, 17) } else {
            let v: Vec<i32> = base.split('-').map(|x| x.parse().unwrap()).collect();
            (v[0], v[1] as u32, v[2] as u32)
        };
        let reference = Local.with_ymd_and_hms(y, m, d, 12, 0, 0).unwrap();
        let texts = match p.ja().parse(input, Some(reference)) {
            Ok(v) => v.iter().map(|r| format!("\"{}\"", esc(&r.text))).collect::<Vec<_>>().join(","),
            Err(e) => format!("\"ERR {}\"", esc(&e.to_string())),
        };
        let date = match p.ja().parse_date(input, Some(reference)) {
            Ok(Some(dt)) => format!("\"{:04}-{:02}-{:02}\"", dt.year(), dt.month(), dt.day()),
            Ok(None) => "null".to_string(),
            Err(e) => format!("\"ERR {}\"", esc(&e.to_string())),
        };
        out.push(format!("{{\"id\":{},\"date\":{},\"texts\":[{}]}}", id, date, texts));
    }
    std::fs::write(format!("{}/whichtime.json", std::env::var("OUT").unwrap_or("out".into())), format!("[{}]", out.join(",\n"))).unwrap();
}
