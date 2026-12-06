#!/usr/bin/env python3
"""Turn a saved Supabase MCP result (the file the tool writes when a result is too large to show) into plain JSON.

Usage: python3 -I tools/money/sql_to_json.py <saved-result.txt> <out.json>
The query must return one row with one json_agg column, as in the bank-statement-check skill. Prints only the row count, so
member data never reaches the chat.
"""
import json, sys

raw = json.loads(open(sys.argv[1], encoding='utf-8').read())['result']
start = raw.index('>\n', raw.index('<untrusted-data-', 200)) + 2
rows = json.loads(raw[start:raw.rindex('</untrusted-data')])
data = list(rows[0].values())[0] or []
json.dump(data, open(sys.argv[2], 'w'), ensure_ascii=False)
print(len(data), 'rows ->', sys.argv[2])
