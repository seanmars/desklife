package watchdog

import "time"

const (
	DefaultWindow      = 60 * time.Second
	DefaultRetryDelay  = 1 * time.Second
	DefaultMaxRestarts = 5
)

type Action int

const (
	ActionNone Action = iota
	ActionRetryNow
	ActionCircuitBroken
)

// Watchdog schedules a delayed re-attach after the desktop layer breaks and trips a
// circuit breaker when breaks happen too often, so DeskLife stops fighting Explorer.
type Watchdog struct {
	window      time.Duration
	retryDelay  time.Duration
	maxRestarts int

	failures      []time.Time
	nextRetry     time.Time
	totalRestarts int
	broken        bool
}

func New() *Watchdog {
	return &Watchdog{window: DefaultWindow, retryDelay: DefaultRetryDelay, maxRestarts: DefaultMaxRestarts}
}

func (w *Watchdog) TotalRestarts() int  { return w.totalRestarts }
func (w *Watchdog) CircuitBroken() bool { return w.broken }

func (w *Watchdog) Reset() {
	w.failures = nil
	w.nextRetry = time.Time{}
	w.broken = false
}

func (w *Watchdog) Evaluate(healthy bool, now time.Time) Action {
	if w.broken {
		return ActionNone
	}
	if healthy {
		w.nextRetry = time.Time{}
		return ActionNone
	}

	if !w.nextRetry.IsZero() {
		if now.Before(w.nextRetry) {
			return ActionNone
		}
		w.nextRetry = time.Time{}
		w.totalRestarts++
		return ActionRetryNow
	}

	w.dropExpiredFailures(now)
	w.failures = append(w.failures, now)
	if len(w.failures) > w.maxRestarts {
		w.broken = true
		return ActionCircuitBroken
	}

	w.nextRetry = now.Add(w.retryDelay)
	return ActionNone
}

func (w *Watchdog) dropExpiredFailures(now time.Time) {
	kept := w.failures[:0]
	for _, t := range w.failures {
		if now.Sub(t) <= w.window {
			kept = append(kept, t)
		}
	}
	w.failures = kept
}
