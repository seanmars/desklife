use std::collections::VecDeque;
use std::time::{Duration, Instant};

const WINDOW_DURATION: Duration = Duration::from_secs(60);
const RETRY_DELAY: Duration = Duration::from_secs(1);
const MAX_RESTARTS_IN_WINDOW: usize = 5;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WatchdogAction {
    None,
    RetryNow,
    CircuitBroken,
}

/// 監控桌布異常銷毀／Explorer 重啟：延遲 1 秒自動重掛，60 秒內超過 5 次即熔斷
pub struct Watchdog {
    restarts: VecDeque<Instant>,
    next_retry: Option<Instant>,
    total_restarts: u32,
    circuit_broken: bool,
}

impl Watchdog {
    pub fn new() -> Self {
        Self {
            restarts: VecDeque::new(),
            next_retry: None,
            total_restarts: 0,
            circuit_broken: false,
        }
    }

    pub fn total_restarts(&self) -> u32 {
        self.total_restarts
    }

    pub fn is_circuit_broken(&self) -> bool {
        self.circuit_broken
    }

    /// 使用者手動點擊重新掛載時重置熔斷狀態
    pub fn reset(&mut self) {
        self.restarts.clear();
        self.next_retry = None;
        self.circuit_broken = false;
    }

    /// 定期由背景輪詢呼叫，判斷是否需要執行重建或觸發熔斷
    pub fn evaluate(&mut self, healthy: bool) -> WatchdogAction {
        if self.circuit_broken {
            return WatchdogAction::None;
        }

        if healthy {
            self.next_retry = None;
            return WatchdogAction::None;
        }

        let now = Instant::now();

        if let Some(due) = self.next_retry {
            if now >= due {
                self.next_retry = None;
                self.total_restarts = self.total_restarts.saturating_add(1);
                return WatchdogAction::RetryNow;
            }
            return WatchdogAction::None;
        }

        // 剛偵測到失效：統計過去 60 秒內的重建次數
        while let Some(&front) = self.restarts.front() {
            if now.duration_since(front) > WINDOW_DURATION {
                self.restarts.pop_front();
            } else {
                break;
            }
        }
        self.restarts.push_back(now);

        if self.restarts.len() > MAX_RESTARTS_IN_WINDOW {
            self.circuit_broken = true;
            self.next_retry = None;
            return WatchdogAction::CircuitBroken;
        }

        // 1 秒後自動重建，避免在 Explorer 重建期間激烈搶奪
        self.next_retry = Some(now + RETRY_DELAY);
        WatchdogAction::None
    }
}
