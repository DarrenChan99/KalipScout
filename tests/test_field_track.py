import numpy as np

from kscout.field_track import tips


def test_tips_ignore_wobbles_and_hidden_frames():
    t = np.arange(0, 20, 0.5)
    m = np.where(t < 5, 8.0, -8.0)      # one real tip at 5 s
    m[(t >= 10) & (t < 11)] = 8.0       # half-second misreads: not held long enough
    m[(t >= 13) & (t < 15)] = np.nan    # hidden
    assert tips(t, m, "aud") == [5.0]
    m[t >= 16] = 8.0                    # tips back
    assert tips(t, m, "aud") == [5.0, 16.0]
