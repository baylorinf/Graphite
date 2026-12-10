#include <iostream>
#include <queue>
#include <vector>
#include <limits>
#include "graph.hpp"

using namespace std;
const long long INF = numeric_limits<long long>::max();

// Dijkstra：从 s 出发到每个点的最短距离
vector<long long> dijkstra(const Graph& g, int s) {
    vector<long long> dist(g.n, INF);
    priority_queue<pair<long long, int>, vector<pair<long long, int>>, greater<>> pq;
    dist[s] = 0;
    pq.push({0, s});
    while (!pq.empty()) {
        auto [d, u] = pq.top();
        pq.pop();
        if (d > dist[u]) continue;
        for (auto [v, w] : g.adj[u]) {
            if (dist[u] + w < dist[v]) {
                dist[v] = dist[u] + w;
                pq.push({dist[v], v});
            }
        }
    }
    return dist;
}

int main() {
    int n, m;
    cin >> n >> m;
    Graph g(n);
    for (int i = 0; i < m; i++) {
        int u, v;
        long long w;
        cin >> u >> v >> w;
        g.addEdge(u, v, w);
    }
    vector<long long> dist = dijkstra(g, 0);
    for (int i = 0; i < n; i++)
        cout << "dist[" << i << "] = " << dist[i] << "\n";
    return 0;
}
