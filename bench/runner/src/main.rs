//! Runs the performance probes and writes one dated report to `bench/results/`.
//!
//!   just bench              every suite
//!   just bench web omiro    only those
//!
//! The probes call the app's own TypeScript, so they run in Node. Suites run one at a time so
//! they don't skew each other's timings. `chat` and `rest` need the test Postgres (4433) and Redis.

use std::error::Error;
use std::net::TcpStream;
use std::path::Path;
use std::process::{Command, ExitCode};
use std::time::Instant;
use std::{env, fs};

use serde_json::{Map, Value, json};

struct Suite {
    name: &'static str,
    dir: &'static str,
    command: &'static [&'static str],
    ports: &'static [u16],
}

const SUITES: &[Suite] = &[
    Suite {
        name: "web",
        dir: ".",
        command: &["node", "apps/web/bench/chat-markdown.mjs"],
        ports: &[],
    },
    Suite {
        name: "omiro",
        dir: "apps/omiro",
        command: &[
            "pnpm",
            "exec",
            "vitest",
            "run",
            "-c",
            "vitest.bench.config.ts",
            "--disableConsoleIntercept",
        ],
        ports: &[],
    },
    Suite {
        name: "chat",
        dir: "services/api",
        command: &[
            "pnpm",
            "exec",
            "tsx",
            "--tsconfig",
            "tsconfig.dev.json",
            "bench/chat/bench.ts",
        ],
        ports: &[4433, 6379],
    },
    Suite {
        name: "rest",
        dir: "services/api",
        command: &[
            "pnpm",
            "exec",
            "vitest",
            "run",
            "--config",
            "bench/rest/vitest.config.ts",
        ],
        ports: &[4433, 6379],
    },
];

/// Trimmed stdout of a command, or an empty string if it fails.
fn output(program: &str, args: &[&str]) -> String {
    Command::new(program)
        .args(args)
        .output()
        .ok()
        .filter(|out| out.status.success())
        .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_owned())
        .unwrap_or_default()
}

fn run_suite(root: &Path, suite: &Suite, scratch: &Path) -> Result<Value, Box<dyn Error>> {
    for port in suite.ports {
        TcpStream::connect(("127.0.0.1", *port))
            .map_err(|_| format!("nothing is listening on port {port}"))?;
    }
    let result = scratch.join(format!("{}.json", suite.name));
    let status = Command::new(suite.command[0])
        .args(&suite.command[1..])
        .current_dir(root.join(suite.dir))
        .env("BENCH_OUT", &result)
        .status()?;
    if !status.success() {
        return Err(format!("exited with {status}").into());
    }
    Ok(serde_json::from_slice(&fs::read(result)?)?)
}

fn run() -> Result<bool, Box<dyn Error>> {
    let wanted: Vec<String> = env::args().skip(1).collect();
    if let Some(unknown) = wanted
        .iter()
        .find(|name| !SUITES.iter().any(|suite| suite.name == name.as_str()))
    {
        let names: Vec<&str> = SUITES.iter().map(|suite| suite.name).collect();
        return Err(format!("unknown suite {unknown}; pick from {}", names.join(", ")).into());
    }

    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .canonicalize()?;
    env::set_current_dir(&root)?;
    let scratch = env::temp_dir().join(format!("bench-{}", std::process::id()));
    fs::create_dir_all(&scratch)?;

    let started = output("date", &["-u", "+%Y-%m-%dT%H-%M-%SZ"]);
    let mut suites = Map::new();
    let mut ok = true;
    for suite in SUITES {
        if !wanted.is_empty() && !wanted.iter().any(|name| name == suite.name) {
            continue;
        }
        println!("\n▶ {}", suite.name);
        let timer = Instant::now();
        let outcome = run_suite(&root, suite, &scratch);
        let seconds = timer.elapsed().as_secs();
        let entry = match outcome {
            Ok(results) => json!({ "ok": true, "seconds": seconds, "results": results }),
            Err(error) => {
                ok = false;
                eprintln!("✗ {}: {error}", suite.name);
                json!({ "ok": false, "seconds": seconds, "error": error.to_string() })
            }
        };
        suites.insert(suite.name.to_owned(), entry);
    }
    fs::remove_dir_all(&scratch)?;

    let report = json!({
        "startedAt": started,
        "git": {
            "branch": output("git", &["branch", "--show-current"]),
            "commit": output("git", &["rev-parse", "HEAD"]),
            "dirty": !output("git", &["status", "--porcelain"]).is_empty(),
        },
        "machine": {
            "os": env::consts::OS,
            "arch": env::consts::ARCH,
            "cpu": output("sysctl", &["-n", "machdep.cpu.brand_string"]),
            "cores": std::thread::available_parallelism().map(usize::from).unwrap_or(0),
            "node": output("node", &["--version"]),
        },
        "suites": suites,
    });
    let directory = root.join("bench/results");
    fs::create_dir_all(&directory)?;
    let path = directory.join(format!("{started}.json"));
    fs::write(&path, serde_json::to_string_pretty(&report)? + "\n")?;
    println!("\nsaved {}", path.display());
    Ok(ok)
}

fn main() -> ExitCode {
    match run() {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::FAILURE,
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}
