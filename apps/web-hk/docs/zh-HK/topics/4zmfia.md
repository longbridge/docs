---
title: "持倉盈虧說明"
topic_id: "1767"
category_slug: "48l80xd"
updated_at: "1755153563"
related: [{"categorySlug":"48l80xd","slug":"fwyeg9","title":"總資產字段說明"},{"categorySlug":"48l80xd","slug":"27b59wr","title":"資產當日盈虧說明"},{"categorySlug":"48l80xd","slug":"28i948m","title":"賬戶字段說明"}]
---
<h2><strong>持倉盈虧以及成本計算</strong></h2><p><strong>持倉盈虧</strong>：代表您當前持有倉位的盈虧。</p><p>計算公式：持倉盈虧=（當前行情價 - 成本）* 持倉數量</p><p> </p><p><strong>成本：</strong>目前系統支持兩種成本價選擇，分別是攤薄成本和平均開倉成本。默認是攤薄成本，如需更改可在 <strong>資產首頁</strong> &gt; <strong>全部功能 </strong>&gt; <strong>資產設置</strong> &gt; <strong>成本計算方式</strong> 進行選擇。</p><p><strong>攤薄成本：</strong></p><p>代表您在開倉至平倉該段持有期內的保本價格，即持有倉位期間每次加倉或減倉都有可能攤高或攤低該成本價。計算了持有期內每次交易的盈虧（不包含傭金及費用等），既考慮買入賣出、也考慮了公司行動分紅的變化。</p><p><strong>計算公式：</strong>攤薄成本=（持有期買入總金額 - 持有期賣出總金額）/當前持有數量</p><blockquote><p><span style="background-color: rgb(255,255,255); color: rgb(6,6,7)">注意：若日內同一方向的交易，如日內做多清仓再建仓，則系統視為做 T，將延續持有期間的數據計算攤薄成本。但如果是不同方向的交易，如日內做空 - 平倉 - 做多，清倉後成本就清空，再次建仓會重新開始計算。</span></p></blockquote><p> </p><p><strong>平均開倉成本：</strong></p><p>代表持有的倉位對應的成本只考慮加倉情況（不包含傭金及費用等），不考慮減倉情況，已經減倉的倉位已經轉為實現盈虧。</p><p><strong>計算公式：</strong>平均開倉成本=（買入前的平均成本價×數量 + 此次買入的價格×數量）÷ 買入後持有數量</p><blockquote><p style="margin-left: 0px"><span style="background-color: rgb(255,255,255); color: rgb(6,6,7)">注意：</span>從建倉開始計算，一旦清倉後成本就清空，再次建倉會重新開始計算。</p></blockquote><p> </p><p><i>總結：成本價僅供參考，資產以結單為準。如果發生公司行動/轉股時，成本價和盈虧的計算可能不準確， 但不會影響您的資產。</i></p>
