---
title: "交易額度批量導入說明"
topic_id: "10717"
category_slug: "misc"
updated_at: "1787120898"
related: []
---
<p>導入具體字段說明如下：</p><p>（註：分幣種交易額度類型若一個客戶需要設置多個幣種，則需要錄入多條記錄）</p><figure class="table" style="width: 100%"><table><colgroup><col style="width: 33.4%"/><col style="width: 12.84%"/><col style="width: 53.76%"/></colgroup><thead><tr><th><strong>導入字段名稱</strong></th><th><strong>是否必填</strong></th><th>字段说明</th></tr></thead><tbody><tr><td>Account No</td><td>必填</td><td>客戶的證券賬號</td></tr><tr><td>Type</td><td>必填</td><td>交易額度類型，只能填 1 和 2，1 代表全幣種，2 代表分幣種</td></tr><tr><td>Currency</td><td>必填</td><td>幣種，如 HKD</td></tr><tr><td>Trading Limit</td><td>必填</td><td>限制為數字，需要&gt;0</td></tr><tr><td>Status</td><td>必填</td><td>只能填 1 或 0，1 代表交易額度生效，0 代表交易額度失效</td></tr><tr><td>Trading Limit Expiration time</td><td>必填</td><td>額度失效時間，格式為&#34;2023/3/8&#34;</td></tr></tbody></table></figure>
