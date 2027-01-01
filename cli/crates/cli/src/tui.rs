use std::io;
use std::time::Duration;

use acw_auth::StoredAuth;
use crossterm::event::{self, Event, KeyCode, KeyEventKind, KeyModifiers};
use ratatui::DefaultTerminal;
use ratatui::Frame;
use ratatui::layout::{Constraint, Direction, Layout};
use ratatui::style::{Modifier, Style};
use ratatui::text::{Line, Span};
use ratatui::widgets::{Block, Borders, Paragraph, Wrap};

pub fn run(auth: Option<StoredAuth>) -> io::Result<()> {
    let mut terminal = ratatui::try_init()?;
    let result = event_loop(&mut terminal, auth.as_ref());
    ratatui::restore();
    result
}

fn event_loop(terminal: &mut DefaultTerminal, auth: Option<&StoredAuth>) -> io::Result<()> {
    loop {
        terminal.draw(|frame| render(frame, auth))?;
        if event::poll(Duration::from_millis(250))?
            && let Event::Key(key) = event::read()?
            && key.kind == KeyEventKind::Press
        {
            let ctrl_c =
                key.modifiers.contains(KeyModifiers::CONTROL) && key.code == KeyCode::Char('c');
            if matches!(key.code, KeyCode::Char('q') | KeyCode::Esc) || ctrl_c {
                return Ok(());
            }
        }
    }
}

fn render(frame: &mut Frame, auth: Option<&StoredAuth>) {
    let chunks = Layout::default()
        .direction(Direction::Vertical)
        .constraints([
            Constraint::Length(3),
            Constraint::Min(0),
            Constraint::Length(1),
        ])
        .split(frame.area());

    let title = Paragraph::new("ACW")
        .block(Block::default().borders(Borders::ALL).title(" acw "))
        .style(Style::default().add_modifier(Modifier::BOLD));
    frame.render_widget(title, chunks[0]);

    let auth_line = match auth {
        Some(auth) if !auth.is_expired() => {
            format!("Signed in as {}", auth.display_name())
        }
        Some(auth) => format!(
            "Session expired for {} - run `acw auth login`",
            auth.display_name()
        ),
        None => "Signed out - run `acw auth login`".to_owned(),
    };

    let body = vec![
        Line::from(""),
        Line::from(Span::raw(auth_line)),
        Line::from(""),
        Line::from("Fetch objects with: acw fetch <key>"),
    ];
    let status = Paragraph::new(body)
        .block(Block::default().borders(Borders::ALL).title(" status "))
        .wrap(Wrap { trim: true });
    frame.render_widget(status, chunks[1]);

    frame.render_widget(Paragraph::new(" q / Esc / Ctrl-C quit "), chunks[2]);
}
