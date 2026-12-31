use crate::error::AppError;
use serde_json::json;

/// One event stream per installation type. Every started step has a terminal event.
#[derive(Clone)]
pub struct Operation(String);

impl Operation {
    pub fn new(id: &str) -> Self {
        Self(format!("operation_{id}"))
    }

    pub fn progress(&self, step_id: &str, mut fields: serde_json::Value) {
        fields["stepId"] = json!(step_id);
        fields["updateType"] = json!("progress");
        crate::emit(&self.0, fields);
    }

    fn update(&self, step_id: &str, update_type: &str, error: Option<&AppError>) {
        crate::emit(
            &self.0,
            json!({
                "stepId": step_id,
                "updateType": update_type,
                "extraDetails": error,
            }),
        );
    }

    pub async fn step<T>(
        &self,
        step_id: &str,
        work: impl Future<Output = Result<T, AppError>>,
    ) -> Result<T, AppError> {
        self.update(step_id, "started", None);
        let result = work.await;
        match &result {
            Ok(_) => self.update(step_id, "finished", None),
            Err(error) => self.update(step_id, "failed", Some(error)),
        }
        result
    }
}
