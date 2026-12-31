def test_predict_crop(monkeypatch):
    import backend.inference.crop_model as cm

    class FakeModel:
        def predict(self, features):
            assert features == [["Black Soil", 6.5]]
            return ["Rice"]

    monkeypatch.setattr(cm, "crop_model", FakeModel())

    result = cm.predict_crop(["Black Soil", 6.5])

    assert result == "Rice"