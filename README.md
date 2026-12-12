# 香港一站式置業入市計劃網站

純靜態前端網站，免建置工具，可直接部署至 **GitHub Pages**。

## 主要功能

1. **Page 1 — 轉租為買與儲蓄目標**
   - 支援月租、現有儲蓄、投資開關（複息機會成本）、新樓／舊樓佣金及裝修開關。
   - 20 年「繼續租樓 vs 買新樓 vs 買舊樓」淨資產走勢圖及轉租為買平衡點計算。
   - 不同目標樓價（$400萬 – $1,000萬）所需儲蓄對照表、與現有儲蓄差額及預計達標月數。
2. **Page 2 — 財務負擔能力與按揭方案**
   - 內建香港 2026 年最新從價印花稅（AVD）自動計算與 HKMC 按揭保險成數規則。
   - 自動調整首期／按揭成數（Auto-Adjust），並排比較新樓（預設 $700萬）與舊樓（預設 $600萬）。
   - 計算家庭真正可用入息（自動扣減 MPF）、DSR（≤ 50%）、樓花期邊租邊供現金流、入伙後月盈餘，以及自動推薦安全入市樓價上限。
   - 內附 7 成 vs 9 成按揭總成本對比及 HSBC 按揭計算器直達連結。
3. **Page 3 — 置業流程與法例參考**
   - 香港最新印花稅稅階表、9 成按揭申請條件及一手新盤買樓流程清單。

## 本機預覽

```powershell
python -m http.server 8000
```

開啟瀏覽器前往 `http://localhost:8000`。

## 執行計算引擎測試

```powershell
node --test tests/calc.test.mjs
```

## 部署至 GitHub Pages

1. 將整個專案推送至 GitHub Repository（例如 `main` 分支）。
2. 前往 Repository 的 **Settings → Pages**。
3. **Source** 選擇 **Deploy from a branch**，分支選 `main`，資料夾選 `/ (root)`，按 **Save**。
4. 等待約 1 分鐘即可透過 `https://<your-username>.github.io/<repo-name>/` 存取網站。
