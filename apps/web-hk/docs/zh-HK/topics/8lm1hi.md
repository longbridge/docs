---
title: "Gamma 敞口功能使用指南"
topic_id: "30945"
category_slug: "marketdataandtrading"
updated_at: "1797937123"
related: []
---
<p style="margin-left: 0px"><strong>Gamma 敞口功能使用指南</strong></p><p style="margin-left: 0px"><strong>一、簡介</strong></p><p style="margin-left: 0px">Gamma 敞口（Gamma Exposure，簡稱 GEX）主要用於衡量做市商在維持 Delta 中性對沖時所面臨的潛在壓力。當市場上大量期權集中在特定行權價時，做市商需要頻繁買賣標的資產進行風險對沖。透過觀察 GEX 的分布情況，投資者可以洞察哪些價格區間可能形成強有力的支撐或阻力，並藉此判斷當前市場波動率是處於被壓制的狀態，還是面臨被放大的風險。</p><p style="margin-left: 0px"><strong>二、指標介紹</strong></p><p style="margin-left: 0px"><strong>總 GEX 曲線</strong>：計算的是在標的資產不同價格下，所有未平倉期權 GEX 的總和；它反映的是在價格小幅波動時，做市商需要的整體對沖方向和力度，是判斷正/負 Gamma 區間及強弱的基準。</p><p style="margin-left: 0px"><strong>零 Gamma 翻轉點</strong>：代表整體市場淨 GEX 由正轉負（或由負轉正）的關鍵臨界價格。這條線是區分市場處於「正 Gamma」還是「負 Gamma」環境的邊界。</p><p style="margin-left: 0px"><strong>看漲/看跌敞口（綠/紅柱）</strong>：分別代表在特定行權價上，按不同到期日彙總的看漲期權與看跌期權的 Gamma 總量（正數向上顯示，負數向下顯示）。結合圖面，當價格接近巨大的看漲敞口（如綠柱）時，上方易形成壓力；接近巨大的看跌敞口（如紅柱）時，下方易形成支撐。</p><p style="margin-left: 0px"><strong>資產現價</strong>：標示當前相關資產的實際價格，幫助投資者直觀對比現價與關鍵行權價、零 Gamma 點的位置關係。</p><p style="margin-left: 0px"><strong>三、應用要點</strong></p><p style="margin-left: 0px">投資者透過觀察 Gamma 區間狀態和看漲看跌牆的位置，可以判斷做市商的行為傾向和價格支撐壓力：</p><p style="margin-left: 0px"><strong>正 Gamma 區間（價格 &gt; 零 Gamma）</strong>：做市商對沖偏向「跌買升賣」（逆勢操作）。此時上方 Call Wall 壓力明顯，下方 Put Wall 支撐明顯，市場價格接近時動力減弱，波動率傾向於被壓制。</p><p style="margin-left: 0px"><strong>負 Gamma 區間（價格 &lt; 零 Gamma）</strong>：做市商對沖偏向「升買跌賣」（順勢操作）。此時若向上突破或向下跌破關鍵點位，極易觸發「Gamma 擠壓（Gamma Squeeze）」，導致價格加速拉升或加速下跌，市場波動率被放大。</p>
