"""Prints the JSON reply POST /ml/query/plan would give for a hand-written plan over demo-moderate, run offline by the real executor (no model)."""
import datetime as dt
import json
import sys

sys.path.insert(0, ".")
from query_plan.executor import execute  # noqa: E402
from query_plan.render import chips, plan_in_words  # noqa: E402
from query_plan.schema import FIELD_NAMES, QueryPlan  # noqa: E402
from query_plan.service import _load_demo_rows, _out  # noqa: E402

now = dt.datetime(2026, 12, 17, tzinfo=dt.timezone.utc)
plan = QueryPlan.model_validate({"order_type": "MARKET", "cost": {"metric": "total_bps", "op": "gt", "versus": "median"},
                                 "sort": {"by": "total_bps", "direction": "desc"}, "limit": 10})
out = _out("synthetic-demo", reason="ok", plan=plan.model_dump(mode="json", by_alias=True, exclude_none=True), inWords=plan_in_words(plan), chips=chips(plan),
           result=execute(plan, _load_demo_rows("demo-moderate"), now), n_calls=1, availableFields=None)
print(json.dumps(out))
