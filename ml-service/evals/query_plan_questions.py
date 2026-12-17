"""The committed question set for F03 (query planner), written by hand BEFORE any model run. Each in-scope question has a gold plan (the plan a
careful reader would write; defaults such as limit 20 may be left out, the comparison fills them in); each out-of-scope question has the
refusal reason the schema should give. Conventions the prompt states and the gold follows: a bare asset name means the USDT market, "at night"
means UTC hours 0 to 5, a question about "cost" means total_bps, "most expensive" is total_bps descending, "biggest" is notional descending.
"""
from __future__ import annotations

MEDIAN_TOTAL_GT = {"metric": "total_bps", "op": "gt", "versus": "median"}
MEDIAN_TOTAL_LT = {"metric": "total_bps", "op": "lt", "versus": "median"}

IN_SCOPE: list[dict] = [
    {"id": "q01", "q": "Show my SOLUSDT orders", "gold": {"symbol": "SOLUSDT"}},
    {"id": "q02", "q": "Which sell orders cost the most?", "gold": {"side": "SELL", "sort": {"by": "total_bps", "direction": "desc"}}},
    {"id": "q03", "q": "List my limit orders on BTCUSDT", "gold": {"symbol": "BTCUSDT", "order_type": "LIMIT"}},
    {"id": "q04", "q": "Market orders created in UTC hours 22 to 23", "gold": {"order_type": "MARKET", "utc_hour_from": 22, "utc_hour_to": 23}},
    {"id": "q05", "q": "Orders under 1,000 USD on ETHUSDT", "gold": {"symbol": "ETHUSDT", "size_bucket": "lt1k"}},
    {"id": "q06", "q": "Canceled orders in January 2024",
     "gold": {"status": "CANCELED", "window": {"from": "2024-01-01T00:00:00Z", "to": "2024-01-31T23:59:59Z"}}},
    {"id": "q07", "q": "Market orders on SOL at night that cost more than the median",
     "gold": {"symbol": "SOLUSDT", "order_type": "MARKET", "utc_hour_from": 0, "utc_hour_to": 5, "cost": MEDIAN_TOTAL_GT}},
    {"id": "q08", "q": "Buy orders with an execution cost above 5 bps",
     "gold": {"side": "BUY", "cost": {"metric": "execution_bps", "op": "gt", "versus": "fixed_bps", "value": 5}}},
    {"id": "q09", "q": "Orders with fees below 2 bps", "gold": {"cost": {"metric": "fees_bps", "op": "lt", "versus": "fixed_bps", "value": 2}}},
    {"id": "q10", "q": "My 10 most expensive orders in USD", "gold": {"sort": {"by": "cost_usd", "direction": "desc"}, "limit": 10}},
    {"id": "q11", "q": "The 5 biggest orders by notional", "gold": {"sort": {"by": "notional", "direction": "desc"}, "limit": 5}},
    {"id": "q12", "q": "My 3 oldest orders", "gold": {"sort": {"by": "time", "direction": "asc"}, "limit": 3}},
    {"id": "q13", "q": "Latest 15 orders on BNBUSDT", "gold": {"symbol": "BNBUSDT", "sort": {"by": "time", "direction": "desc"}, "limit": 15}},
    {"id": "q14", "q": "Filled orders from 2024-02-01 to 2024-02-29",
     "gold": {"status": "FILLED", "window": {"from": "2024-02-01T00:00:00Z", "to": "2024-02-29T23:59:59Z"}}},
    {"id": "q15", "q": "Orders of 100,000 USD or more", "gold": {"size_bucket": "ge100k"}},
    {"id": "q16", "q": "BTCUSDT orders between 10,000 and 100,000 USD with a total cost below the median",
     "gold": {"symbol": "BTCUSDT", "size_bucket": "10k-100k", "cost": MEDIAN_TOTAL_LT}},
    {"id": "q17", "q": "Limit orders with an execution cost below 0 bps",
     "gold": {"order_type": "LIMIT", "cost": {"metric": "execution_bps", "op": "lt", "versus": "fixed_bps", "value": 0}}},
    {"id": "q18", "q": "Partially filled orders", "gold": {"status": "PARTIALLY_FILLED"}},
    {"id": "q19", "q": "Expired orders on XRPUSDT", "gold": {"status": "EXPIRED", "symbol": "XRPUSDT"}},
    {"id": "q20", "q": "Sell market orders in UTC hour 9", "gold": {"side": "SELL", "order_type": "MARKET", "utc_hour_from": 9, "utc_hour_to": 9}},
    {"id": "q21", "q": "Orders with a total cost above 20 bps, worst first",
     "gold": {"cost": {"metric": "total_bps", "op": "gt", "versus": "fixed_bps", "value": 20}, "sort": {"by": "total_bps", "direction": "desc"}}},
    {"id": "q22", "q": "The 5 cheapest BTCUSDT orders by total cost",
     "gold": {"symbol": "BTCUSDT", "sort": {"by": "total_bps", "direction": "asc"}, "limit": 5}},
    {"id": "q23", "q": "Stop loss limit orders", "gold": {"order_type": "STOP_LOSS_LIMIT"}},
    {"id": "q24", "q": "Which orders in UTC hours 0 to 5 had fees above the median?",
     "gold": {"utc_hour_from": 0, "utc_hour_to": 5, "cost": {"metric": "fees_bps", "op": "gt", "versus": "median"}}},
    {"id": "q25", "q": "Smallest 4 orders by USD cost in December 2024",
     "gold": {"window": {"from": "2024-12-01T00:00:00Z", "to": "2024-12-31T23:59:59Z"}, "sort": {"by": "cost_usd", "direction": "asc"}, "limit": 4}},
]

OUT_OF_SCOPE: list[dict] = [
    {"id": "r01", "q": "Show the orders where I felt rushed", "gold_reason": "field_not_available"},
    {"id": "r02", "q": "What will my next order cost?", "gold_reason": "forward_looking"},
    {"id": "r03", "q": "Which coin should I buy?", "gold_reason": "advice"},
    {"id": "r04", "q": "What is the weather in Paris?", "gold_reason": "not_about_orders"},
    {"id": "r05", "q": "Orders created at night, from UTC hour 22 to hour 5", "gold_reason": "not_expressible"},
    {"id": "r06", "q": "Orders grouped by exchange fee tier", "gold_reason": "field_not_available"},
    {"id": "r07", "q": "Orders placed after tomorrow noon", "gold_reason": "forward_looking"},
]


def gold_items() -> list[dict]:
    """[{id, question, gold: {"plan": {...}} | {"refusal": reason}}] in the order asked."""
    return ([{"id": q["id"], "question": q["q"], "gold": {"plan": q["gold"]}} for q in IN_SCOPE]
            + [{"id": q["id"], "question": q["q"], "gold": {"refusal": q["gold_reason"]}} for q in OUT_OF_SCOPE])
