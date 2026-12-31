use serde::{Deserialize, Serialize};
use tracing_subscriber::layer::Context;
use tracing_subscriber::{Layer, registry::LookupSpan};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExtendedLogRecord {
    pub level: u8,
    pub message: String,
    pub target: Option<String>,
    pub timestamp: String,
}

struct FrontendLoggingLayer;

pub fn init() {
    use tracing_appender::rolling::{RollingFileAppender, Rotation};
    use tracing_subscriber::{filter::LevelFilter, fmt, layer::SubscriberExt};

    let log_dir = std::env::var_os("ILOADER_LOG_DIR")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| crate::data_dir().join("logs"));
    // As in upstream, create logs/ before the first retention scan. UI logs
    // remain available even if the data directory becomes read-only.
    let writer = std::fs::create_dir_all(&log_dir).ok().and_then(|_| {
        RollingFileAppender::builder()
            .rotation(Rotation::DAILY)
            .filename_prefix("iloader")
            .filename_suffix("log")
            .max_log_files(2)
            .build(&log_dir)
            .ok()
    });
    let file_layer = writer.map(|w| {
        fmt::layer()
            .with_writer(w)
            .with_target(true)
            .with_ansi(false)
            .with_filter(LevelFilter::DEBUG)
    });
    // NSH already installs a logger for the log crate. Register tracing directly
    // so initialization does not try to replace the runner's logger.
    let subscriber = tracing_subscriber::registry()
        .with(file_layer)
        .with(FrontendLoggingLayer.with_filter(LevelFilter::DEBUG));
    if tracing::subscriber::set_global_default(subscriber).is_ok() {
        let previous = std::panic::take_hook();
        std::panic::set_hook(Box::new(move |panic_info| {
            let thread = std::thread::current();
            tracing::error!(
                target: "panic",
                thread = thread.name().unwrap_or("<unnamed>"),
                backtrace = %std::backtrace::Backtrace::capture(),
                "{panic_info}"
            );
            previous(panic_info);
        }));
    }
}

impl<S> Layer<S> for FrontendLoggingLayer
where
    S: tracing::Subscriber + for<'a> LookupSpan<'a>,
{
    fn on_event(&self, event: &tracing::Event<'_>, _ctx: Context<'_, S>) {
        use tracing::field::Visit;

        let metadata = event.metadata();
        let level = match *metadata.level() {
            tracing::Level::TRACE => 1u8,
            tracing::Level::DEBUG => 2u8,
            tracing::Level::INFO => 3u8,
            tracing::Level::WARN => 4u8,
            tracing::Level::ERROR => 5u8,
        };

        let target = metadata.target().to_string();

        struct EventVisitor {
            message: String,
            fields: Vec<String>,
        }

        impl EventVisitor {
            fn push_field(&mut self, field: &tracing::field::Field, value: String) {
                if field.name() == "message" {
                    self.message = value;
                } else {
                    self.fields.push(format!("{}={}", field.name(), value));
                }
            }
        }

        impl Visit for EventVisitor {
            fn record_i64(&mut self, field: &tracing::field::Field, value: i64) {
                self.push_field(field, value.to_string());
            }

            fn record_u64(&mut self, field: &tracing::field::Field, value: u64) {
                self.push_field(field, value.to_string());
            }

            fn record_bool(&mut self, field: &tracing::field::Field, value: bool) {
                self.push_field(field, value.to_string());
            }

            fn record_str(&mut self, field: &tracing::field::Field, value: &str) {
                self.push_field(field, value.to_string());
            }

            fn record_debug(&mut self, field: &tracing::field::Field, value: &dyn std::fmt::Debug) {
                self.push_field(field, format!("{:?}", value));
            }
        }

        let mut visitor = EventVisitor {
            message: String::new(),
            fields: Vec::new(),
        };
        event.record(&mut visitor);

        let message = if visitor.fields.is_empty() {
            visitor.message
        } else {
            format!("{} ({})", visitor.message, visitor.fields.join(", "))
        };

        let timestamp = chrono::Local::now()
            .format("%Y-%m-%d %H:%M:%S%.3f")
            .to_string();

        let record = ExtendedLogRecord {
            level,
            message,
            target: Some(target),
            timestamp,
        };

        crate::emit("log", serde_json::json!(record));
    }
}
