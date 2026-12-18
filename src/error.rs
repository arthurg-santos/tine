use std::fmt;

/// Error carrying a child process exit code so `tine run` / `tine build`
/// propagate failures from cargo-tauri instead of masking them as `1`.
#[derive(Debug)]
pub struct ExitStatusError(pub i32);

impl fmt::Display for ExitStatusError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "command failed with exit code {}", self.0)
    }
}

impl std::error::Error for ExitStatusError {}

pub fn exit_status(code: i32) -> anyhow::Error {
    anyhow::Error::new(ExitStatusError(code))
}

/// Exit code without an extra error line: the command already reported
/// the failure itself (used by `tine validate`, exit code 2).
#[derive(Debug)]
pub struct SilentExitStatus(pub i32);

impl fmt::Display for SilentExitStatus {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "exit code {}", self.0)
    }
}

impl std::error::Error for SilentExitStatus {}

pub fn silent_exit_status(code: i32) -> anyhow::Error {
    anyhow::Error::new(SilentExitStatus(code))
}
