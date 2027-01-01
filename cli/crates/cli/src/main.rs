mod api;
mod fetch;
mod tui;

use std::process::ExitCode;

use acw_auth::{AuthConfig, clear_stored_auth, load_stored_auth, login};
use clap::{Parser, Subcommand};

#[derive(Debug, Parser)]
#[command(name = "acw", version, about = "ACW command-line client and TUI")]
struct Cli {
    #[command(subcommand)]
    command: Option<Command>,
}

#[derive(Debug, Subcommand)]
enum Command {
    /// Manage ACW authentication
    Auth {
        #[command(subcommand)]
        command: AuthCommand,
    },
    /// Fetch an object from the ACW build-objects bucket
    Fetch {
        /// Object key in the bucket (test/girl resolves to test/girl.jpg)
        key: String,
    },
    /// Show the account's subscription status from the ACW API
    Subscription,
}

#[derive(Debug, Subcommand)]
enum AuthCommand {
    /// Sign in with Clerk OAuth (PKCE + loopback callback)
    Login {
        /// Print the sign-in URL instead of opening a browser
        #[arg(long)]
        no_browser: bool,
    },
    /// Show the stored authentication status
    Status,
    /// Remove stored credentials
    Logout,
}

#[tokio::main]
async fn main() -> ExitCode {
    let cli = Cli::parse();
    let result = match cli.command {
        None => run_tui(),
        Some(Command::Auth { command }) => run_auth(command).await,
        Some(Command::Fetch { key }) => fetch::fetch_to_stdout(&key).await,
        Some(Command::Subscription) => run_subscription().await,
    };

    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("acw: {error:#}");
            ExitCode::FAILURE
        }
    }
}

fn run_tui() -> anyhow::Result<()> {
    let auth = load_stored_auth().ok().flatten();
    tui::run(auth)?;
    Ok(())
}

async fn run_auth(command: AuthCommand) -> anyhow::Result<()> {
    match command {
        AuthCommand::Login { no_browser } => {
            let result = login(AuthConfig::default(), !no_browser).await?;
            println!("signed in as {}", result.auth.display_name());
            eprintln!("credentials stored at {}", result.stored_at.display());
        }
        AuthCommand::Status => match load_stored_auth()? {
            Some(auth) if auth.is_expired() => {
                println!("expired {}", auth.display_name());
            }
            Some(auth) => {
                println!("signed in {}", auth.display_name());
            }
            None => println!("signed out"),
        },
        AuthCommand::Logout => {
            if clear_stored_auth()? {
                println!("signed out");
            } else {
                println!("already signed out");
            }
        }
    }
    Ok(())
}

async fn run_subscription() -> anyhow::Result<()> {
    let access_token = api::stored_access_token()?;
    let status = api::fetch_subscription(&access_token).await?;
    println!("subscription: {}", api::format_subscription(&status));
    Ok(())
}
