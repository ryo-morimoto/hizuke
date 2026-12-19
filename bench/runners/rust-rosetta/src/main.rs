use rosetta_date::{parse_with_options, ParseOptions, RosettaDateTime, TzOffset};

fn main() {
    let tsv = std::fs::read_to_string(&std::env::var("CORPUS").unwrap_or("../../corpus/main.tsv".into())).unwrap();
    let jst = TzOffset::from_hm(9, 0);
    let mut out = Vec::new();
    for line in tsv.lines().skip(1) {
        let f: Vec<&str> = line.split('\t').collect();
        let id = f[0];
        let input = f[1];
        let base = f.get(2).copied().unwrap_or("");
        let (y, m, d) = if base.is_empty() { (2026, 12, 17) } else {
            let v: Vec<i32> = base.split('-').map(|x| x.parse().unwrap()).collect();
            (v[0], v[1] as u8, v[2] as u8)
        };
        let reference = RosettaDateTime::from_components(y, m, d, 12, 0, 0, jst).unwrap();
        let opts = ParseOptions {
            languages: Some(vec![&rosetta_date::i18n::ja::JAPANESE]),
            default_tz: jst,
            base_time: Some(reference),
            ..Default::default()
        };
        let date = match parse_with_options(input, &opts) {
            Ok(dt) => format!("\"{:04}-{:02}-{:02}\"", dt.year(), dt.month(), dt.day()),
            Err(e) => { let _ = e; "null".to_string() }
        };
        let errs = match parse_with_options(input, &opts) { Err(e) => format!("\"{}\"", e.to_string().replace('"', "'")), _ => "null".into() };
        out.push(format!("{{\"id\":{},\"date\":{},\"err\":{}}}", id, date, errs));
    }
    std::fs::write(format!("{}/rosetta.json", std::env::var("OUT").unwrap_or("out".into())), format!("[{}]", out.join(",\n"))).unwrap();
}
