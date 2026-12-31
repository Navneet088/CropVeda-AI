import pytest
import backend.inference.fertilizer_model as fm


def test_predict_fertilizer_requires_list_or_tuple():
    with pytest.raises(ValueError, match="list or tuple"):
        fm.predict_fertilizer("bad")


def test_predict_fertilizer_requires_exactly_19_features():
    with pytest.raises(ValueError, match="Expected 19"):
        fm.predict_fertilizer([1] * 18)


def test_fertilizer_feature_index_partition():
    assert len(fm.CATEGORICAL_INDEXES) == 7
    assert len(fm.NUMERICAL_INDEXES) == 12
    assert sorted(fm.CATEGORICAL_INDEXES + fm.NUMERICAL_INDEXES) == list(range(19))