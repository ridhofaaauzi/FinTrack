package domain

import (
	"testing"
)

func TestComputeMetricDelta(t *testing.T) {
	// Decrease by 20%
	d1 := ComputeMetricDelta(800_000, 1_000_000)
	if d1.Diff != -200_000 || d1.ChangePercent == nil || *d1.ChangePercent != -20.0 {
		t.Fatalf("expected diff=-200000 pct=-20, got %+v", d1)
	}

	// Previous is zero -> ChangePercent is nil (avoid division by zero)
	d2 := ComputeMetricDelta(500_000, 0)
	if d2.Diff != 500_000 || d2.ChangePercent != nil {
		t.Fatalf("expected diff=500000 pct=nil, got %+v", d2)
	}

	// Negative previous (e.g. NetCashFlow improved from -100k to +100k -> +200%)
	d3 := ComputeMetricDelta(100_000, -100_000)
	if d3.Diff != 200_000 || d3.ChangePercent == nil || *d3.ChangePercent != 200.0 {
		t.Fatalf("expected diff=200000 pct=200, got %+v", d3)
	}
}

func TestBuildCategoryComparisons(t *testing.T) {
	cur := []CategoryBreakdownItem{
		{CategoryName: "Makan", TotalAmount: 800_000},
		{CategoryName: "Kopi", TotalAmount: 250_000},
	}
	prev := []CategoryBreakdownItem{
		{CategoryName: "Makan", TotalAmount: 1_000_000},
		{CategoryName: "Transport", TotalAmount: 300_000},
	}

	items := BuildCategoryComparisons(cur, prev)
	if len(items) != 3 {
		t.Fatalf("expected 3 merged categories, got %d", len(items))
	}
	// Sorted by largest abs(diff): Transport (-300k), Kopi (+250k), Makan (-200k)
	if items[0].CategoryName != "Transport" || items[0].Diff != -300_000 {
		t.Fatalf("expected Transport first with -300000, got %+v", items[0])
	}
	if items[1].CategoryName != "Kopi" || items[1].ChangePercent != nil {
		t.Fatalf("expected Kopi second with nil pct, got %+v", items[1])
	}
	if items[2].CategoryName != "Makan" || items[2].ChangePercent == nil || *items[2].ChangePercent != -20.0 {
		t.Fatalf("expected Makan third with -20%%, got %+v", items[2])
	}
}
