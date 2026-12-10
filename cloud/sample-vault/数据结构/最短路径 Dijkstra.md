---
tags: [数据结构, 图论]
---
每次从 **未确定** 的点中取出距离最小的点 $u$，用它松弛所有出边：
$$d(v)\leftarrow\min\big(d(v),\ d(u)+w(u,v)\big).$$

- 用 [[二叉堆|优先队列]] 实现：$O\big((V+E)\log V\big)$
- 要求边权 **非负**；有负权边时用 Bellman–Ford
- 代码：`最短路径/main.cpp`
