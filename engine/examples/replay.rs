//! Replays cases from standard input with the native engine, for the parity check.
//!
//! Each line is `<level hex> <inputs hex>`; each answer is
//! `<cleared 0|1> <ticks> <death> <state hash hex>` or `error <code>`.

use std::io::{self, BufRead, Write};

fn main() -> io::Result<()> {
    let mut out = io::BufWriter::new(io::stdout().lock());
    for line in io::stdin().lock().lines() {
        let line = line?;
        let (level, inputs) = line.split_once(' ').unwrap_or((&line, ""));
        match run_it_back_engine::replay(&unhex(level), &unhex(inputs)) {
            Ok(o) => writeln!(
                out,
                "{} {} {} {:016x}",
                u8::from(o.cleared),
                o.ticks,
                o.death as u8,
                o.state_hash
            )?,
            Err(e) => writeln!(out, "error {}", e as u32)?,
        }
    }
    out.flush()
}

fn unhex(text: &str) -> Vec<u8> {
    (0..text.len() / 2)
        .map(|i| u8::from_str_radix(&text[2 * i..2 * i + 2], 16).expect("hex"))
        .collect()
}
