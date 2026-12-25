from kscout.bench import tip_report


def test_wrong_period_and_failed_matches_count_against_the_score():
    truth = {n: {a: {"auto": 1, "teleop": 1} for a in ("red", "blue")} for n in ("Q02", "Q17", "Q03")}
    got = [{"n": "Q02", "red": [10, 60], "blue": [50, 60]}, {"n": "Q03", "why": "field not found"}, {"n": "Q17", "red": [5, 90], "blue": []}]
    t = tip_report(got, truth)["tally"]
    assert t["dev"] == [2, 1, 4, 2]
    assert t["held_back"] == [1, 1, 2, 0]
