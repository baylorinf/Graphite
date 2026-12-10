#pragma once
#include <vector>
#include <utility>

// 邻接表：adj[u] = {(v, w), ...}
struct Graph {
    int n;
    std::vector<std::vector<std::pair<int, long long>>> adj;
    explicit Graph(int n) : n(n), adj(n) {}
    void addEdge(int u, int v, long long w) { adj[u].push_back({v, w}); }
};
