---
title: "交易额度批量导入说明"
topic_id: "10717"
category_slug: "misc"
updated_at: "1787120898"
related: []
---
<p>导入具体字段说明如下：</p><p>（注：分币种交易额度类型若一个客户需要设置多个币种，则需要录入多条记录）</p><figure class="table" style="width: 100%"><table><colgroup><col style="width: 31.11%"/><col style="width: 12.84%"/><col style="width: 56.05%"/></colgroup><thead><tr><th><strong>导入字段名称</strong></th><th><strong>是否必填</strong></th><th>字段说明</th></tr></thead><tbody><tr><td>Account No</td><td>必填</td><td>客户的证券账号</td></tr><tr><td>Type</td><td>必填</td><td>交易额度类型，只能填 1 和 2，1 代表全币种，2 代表分币种</td></tr><tr><td>Currency</td><td>必填</td><td>币种，如 HKD</td></tr><tr><td>Trading Limit</td><td>必填</td><td>限制为数字，需要&gt;0</td></tr><tr><td>Status</td><td>必填</td><td>只能填 1 或 0，1 代表交易额度生效，0 代表交易额度失效</td></tr><tr><td>Trading Limit Expiration time</td><td>必填</td><td>额度失效时间，格式为&#34;2023/3/8&#34;。系统会默认按填写日期的 18:00:00 失效</td></tr></tbody></table></figure>
