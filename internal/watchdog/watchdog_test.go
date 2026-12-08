package watchdog

import (
	"testing"
	"time"
)

func TestHealthyNeverActs(t *testing.T) {
	w := New()
	now := time.Now()
	for i := range 10 {
		if got := w.Evaluate(true, now.Add(time.Duration(i)*time.Second)); got != ActionNone {
			t.Fatalf("healthy evaluation %d returned %v", i, got)
		}
	}
}

func TestRetryAfterDelay(t *testing.T) {
	w := New()
	now := time.Now()

	if got := w.Evaluate(false, now); got != ActionNone {
		t.Fatalf("first failure returned %v, want ActionNone", got)
	}
	if got := w.Evaluate(false, now.Add(500*time.Millisecond)); got != ActionNone {
		t.Fatalf("before retry delay returned %v, want ActionNone", got)
	}
	if got := w.Evaluate(false, now.Add(DefaultRetryDelay)); got != ActionRetryNow {
		t.Fatalf("after retry delay returned %v, want ActionRetryNow", got)
	}
	if w.TotalRestarts() != 1 {
		t.Fatalf("TotalRestarts = %d, want 1", w.TotalRestarts())
	}
}

func TestRecoveryCancelsPendingRetry(t *testing.T) {
	w := New()
	now := time.Now()
	w.Evaluate(false, now)
	w.Evaluate(true, now.Add(200*time.Millisecond))
	if got := w.Evaluate(false, now.Add(2*time.Second)); got != ActionNone {
		t.Fatalf("new failure after recovery returned %v, want ActionNone", got)
	}
}

func breakOnce(w *Watchdog, at time.Time) Action {
	if got := w.Evaluate(false, at); got != ActionNone {
		return got
	}
	return w.Evaluate(false, at.Add(DefaultRetryDelay))
}

func TestCircuitBreaksAfterTooManyFailures(t *testing.T) {
	w := New()
	start := time.Now()

	for i := range DefaultMaxRestarts {
		if got := breakOnce(w, start.Add(time.Duration(i)*5*time.Second)); got != ActionRetryNow {
			t.Fatalf("failure %d returned %v, want ActionRetryNow", i, got)
		}
		w.Evaluate(true, start.Add(time.Duration(i)*5*time.Second+2*time.Second))
	}

	if got := w.Evaluate(false, start.Add(30*time.Second)); got != ActionCircuitBroken {
		t.Fatalf("failure over limit returned %v, want ActionCircuitBroken", got)
	}
	if !w.CircuitBroken() {
		t.Fatal("CircuitBroken() = false, want true")
	}
	if got := w.Evaluate(false, start.Add(40*time.Second)); got != ActionNone {
		t.Fatalf("broken watchdog returned %v, want ActionNone", got)
	}

	w.Reset()
	if w.CircuitBroken() {
		t.Fatal("CircuitBroken() after Reset = true, want false")
	}
}

func TestOldFailuresExpire(t *testing.T) {
	w := New()
	start := time.Now()

	for i := range DefaultMaxRestarts {
		breakOnce(w, start.Add(time.Duration(i)*time.Second*2))
		w.Evaluate(true, start.Add(time.Duration(i)*time.Second*2+time.Second+time.Millisecond))
	}

	later := start.Add(DefaultWindow + 30*time.Second)
	if got := breakOnce(w, later); got != ActionRetryNow {
		t.Fatalf("failure after window expiry returned %v, want ActionRetryNow", got)
	}
}
