"""Checks the border wait history and forecast with three weeks of made-up waits: a Monday-Friday rush at San Ysidro
from 6 to 9 am (90 min), 25 min otherwise. Run: python3 scripts/router/test_border_forecast.py"""
import datetime, os, sys, tempfile
d = tempfile.mkdtemp()
os.environ['PLACES_REPORTS'] = os.path.join(d, 'r.db'); os.environ['BORDER_HIST'] = os.path.join(d, 'h.db')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import places_server as s
from zoneinfo import ZoneInfo
z = ZoneInfo('America/Los_Angeles')
start, rows = datetime.datetime(2026, 11, 16, tzinfo=z).timestamp(), []
for i in range(21 * 96):
    ts = start + i * 900
    t = datetime.datetime.fromtimestamp(ts, z)
    std = 90 if t.weekday() < 5 and 6 <= t.hour < 9 else 25
    rows += s.border_samples([
        {'border': 'Mexican Border', 'port_number': '250401', 'passenger_vehicle_lanes': {
            'standard_lanes': {'delay_minutes': str(std), 'operational_status': 'delay'},
            'ready_lanes': {'delay_minutes': '', 'operational_status': 'Update Pending'}}},
        {'border': 'Canadian Border', 'port_number': '090101', 'passenger_vehicle_lanes': {'standard_lanes': {'delay_minutes': '5'}}}], ts)
assert {r[0] for r in rows} == {'250401'} and {r[1] for r in rows} == {'standard'}, 'only crossings from Mexico, lanes with a wait'
c = s.hist_db(); c.executemany('INSERT INTO waits VALUES (?,?,?,?,?,?)', rows); c.commit(); c.close()
mon5 = datetime.datetime(2026, 12, 7, 5, 0, tzinfo=z).timestamp()
v = s.border_forecast(mon5)[1]['ports']['250401']['standard']
assert len(v) == 33 and v[0] == 25 and v[4] == 90 and v[15] == 90 and v[16] == 25, v
sat5 = datetime.datetime(2026, 12, 12, 5, 0, tzinfo=z).timestamp(); s.forecast_cache['at'] = 0
assert set(s.border_forecast(sat5)[1]['ports']['250401']['standard']) == {25}, 'no rush on Saturday'
assert str(s.port_zone('260401')) == 'America/Phoenix' and str(s.port_zone('240301')) == 'America/Chicago'
print('ok')
