"""
Prometheus metrics instrumentation for Asch.
Tracks task success, judge panel approval, agent latency, and resource usage.
"""

from prometheus_client import Counter, Gauge, Histogram, generate_latest, REGISTRY
from fastapi import APIRouter, Response
from fastapi.responses import PlainTextResponse

router = APIRouter(tags=["Metrics"])

# ---------------------------------------------------------------------------
# Task metrics
# ---------------------------------------------------------------------------
task_success_counter = Counter(
    'asch_tasks_total',
    'Total number of pipeline tasks executed, labelled with verdict',
    ['verdict']
)

task_duration_seconds = Histogram(
    'asch_task_duration_seconds',
    'Time taken to complete a complete pipeline task',
    buckets=[1, 5, 10, 30, 60, 120, 300, 600, 1200]
)

# ---------------------------------------------------------------------------
# Judge panel metrics
# ---------------------------------------------------------------------------
council_approval_rate = Gauge(
    'asch_council_approval_rate',
    'Current ratio of APPROVED verdicts to total verdicts'
)

council_deliberation_seconds = Histogram(
    'asch_council_deliberation_seconds',
    'Time taken by the judge panel to deliberate',
    buckets=[0.5, 1, 2, 5, 10, 20, 30, 60]
)

# ---------------------------------------------------------------------------
# Agent metrics
# ---------------------------------------------------------------------------
agent_latency_seconds = Histogram(
    'asch_agent_latency_seconds',
    'Latency of individual agent responses',
    ['agent_name'],
    buckets=[0.1, 0.5, 1, 2, 5, 10, 20, 30]
)

# ---------------------------------------------------------------------------
# Resource metrics
# ---------------------------------------------------------------------------
cpu_usage_percent = Gauge(
    'asch_cpu_usage_percent',
    'Current CPU usage percentage'
)

memory_usage_bytes = Gauge(
    'asch_memory_usage_bytes',
    'Current memory usage in bytes'
)

# ---------------------------------------------------------------------------
# Metrics endpoint
# ---------------------------------------------------------------------------
@router.get("/metrics", response_class=PlainTextResponse)
async def metrics():
    """Expose Prometheus metrics."""
    return Response(content=generate_latest(REGISTRY), media_type="text/plain")
