from kscout.overlay import match_start, tip_times


def test_start_survives_the_transition_countdown_but_not_a_cut():
    def shown(m):  # what the clock displays at match second m
        left = 150 - m if m < 30 else 38 - m if m < 38 else 158 - m
        return int(-(-left // 1))

    ticks = [(12.3 + i / 5, shown(i / 5)) for i in range(158 * 5)]
    s, spread, _ = match_start(ticks)
    assert abs(s - 12.3) <= 0.15 and spread <= 0.2
    # 20 s cut out in the middle: two different starts, so no answer
    cut = [(t if t < 90 else t - 20, c) for t, c in ticks if not 90 <= t < 110]
    assert match_start(cut) is None


def test_misread_is_ignored_and_a_taken_back_tip_is_dropped():
    def show(*runs):  # (seconds, count) pairs -> 5 readings a second
        out, t = [], 0.0
        for dur, v in runs:
            for _ in range(round(dur * 5)):
                out.append((round(t, 1), v))
                t += 0.2
        return out

    tips, fixes = tip_times(show((10, 0), (0.4, 7), (10, 0), (10, 1), (0.4, 0), (10, 1), (5, 2), (10, 1), (10, 2)))
    assert [t["t"] for t in tips] == [20.4, 55.8]
    assert [t["before"] for t in tips] == [20.2, 55.6]
    assert [(f["from"], f["to"]) for f in fixes] == [(2, 1)]
