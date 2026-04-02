"""
PalomaOS - Mapeo de redes de influencia politica.
Construye grafos de interacciones entre actores politicos,
calcula metricas de centralidad e identifica comunidades/echo chambers.
"""
import math
from collections import Counter, defaultdict
from datetime import datetime, timezone

from logger import get_logger

logger = get_logger("influence")

try:
    import networkx as nx
    from networkx.algorithms.community import greedy_modularity_communities
    _HAS_NETWORKX = True
except ImportError:
    _HAS_NETWORKX = False


def build_interaction_graph(
    comments: list[dict],
) -> dict:
    """Construye un grafo de interacciones a partir de comentarios.
    Nodos = autores, Edges = menciones/respuestas/retweets.

    Returns: {
        "nodes": [{"id": str, "label": str, "metrics": dict}],
        "edges": [{"source": str, "target": str, "weight": int, "type": str}],
        "communities": [[str]],
        "stats": dict,
    }
    """
    if not _HAS_NETWORKX:
        return _build_simple_graph(comments)

    G = nx.DiGraph()

    # Construir grafo de interacciones
    for c in comments:
        author = c.get("author", "").strip()
        if not author or author == "desconocido":
            continue

        # Agregar nodo con atributos
        if not G.has_node(author):
            G.add_node(author, **{
                "platform": c.get("platform", "unknown"),
                "follower_count": c.get("follower_count", 0) or 0,
                "total_engagement": 0,
                "post_count": 0,
                "sentiment_sum": 0.0,
            })

        G.nodes[author]["post_count"] += 1
        G.nodes[author]["total_engagement"] += c.get("engagement_score", 0) or 0
        score_map = {"positive": 1, "negative": -1, "neutral": 0}
        G.nodes[author]["sentiment_sum"] += score_map.get(c.get("sentiment", "neutral"), 0)

        # Extraer menciones del texto
        import re
        text = c.get("text", "")
        mentions = re.findall(r'@(\w+)', text)
        for mentioned in mentions:
            mentioned = f"@{mentioned}"
            if mentioned != author:
                if G.has_edge(author, mentioned):
                    G[author][mentioned]["weight"] += 1
                else:
                    G.add_edge(author, mentioned, weight=1, type="mention")

        # Hashtags compartidos crean edges implicitos
        hashtags = c.get("hashtags", [])
        entities = c.get("entities", [])
        for entity in entities:
            entity_node = f"[{entity}]"
            if not G.has_node(entity_node):
                G.add_node(entity_node, type="entity", post_count=0, total_engagement=0)
            if G.has_edge(author, entity_node):
                G[author][entity_node]["weight"] += 1
            else:
                G.add_edge(author, entity_node, weight=1, type="entity_mention")

    if G.number_of_nodes() == 0:
        return {"nodes": [], "edges": [], "communities": [], "stats": {}}

    # Calcular metricas de centralidad
    try:
        pagerank = nx.pagerank(G, alpha=0.85, max_iter=100)
    except Exception:
        pagerank = {n: 1.0 / G.number_of_nodes() for n in G.nodes()}

    try:
        betweenness = nx.betweenness_centrality(G, normalized=True)
    except Exception:
        betweenness = {n: 0.0 for n in G.nodes()}

    in_degree = dict(G.in_degree(weight="weight"))
    out_degree = dict(G.out_degree(weight="weight"))

    # Deteccion de comunidades (en grafo no dirigido)
    communities_list = []
    try:
        G_undirected = G.to_undirected()
        if G_undirected.number_of_edges() > 0:
            communities = greedy_modularity_communities(G_undirected)
            communities_list = [list(c) for c in communities]
    except Exception as e:
        logger.debug(f"[Influence] Community detection error: {e}")

    # Construir output
    nodes = []
    for node in G.nodes():
        data = G.nodes[node]
        influence_score = _calculate_influence_score(
            pagerank=pagerank.get(node, 0),
            betweenness=betweenness.get(node, 0),
            in_degree=in_degree.get(node, 0),
            follower_count=data.get("follower_count", 0),
            engagement=data.get("total_engagement", 0),
        )

        # Determinar comunidad
        community_id = -1
        for i, comm in enumerate(communities_list):
            if node in comm:
                community_id = i
                break

        nodes.append({
            "id": node,
            "label": node,
            "type": data.get("type", "user"),
            "platform": data.get("platform", "unknown"),
            "metrics": {
                "pagerank": round(pagerank.get(node, 0), 6),
                "betweenness": round(betweenness.get(node, 0), 6),
                "in_degree": in_degree.get(node, 0),
                "out_degree": out_degree.get(node, 0),
                "influence_score": round(influence_score, 4),
                "follower_count": data.get("follower_count", 0),
                "post_count": data.get("post_count", 0),
                "total_engagement": data.get("total_engagement", 0),
                "avg_sentiment": round(
                    data.get("sentiment_sum", 0) / max(data.get("post_count", 1), 1), 3
                ),
            },
            "community_id": community_id,
        })

    edges = []
    for u, v, data in G.edges(data=True):
        edges.append({
            "source": u,
            "target": v,
            "weight": data.get("weight", 1),
            "type": data.get("type", "interaction"),
        })

    # Estadisticas globales
    stats = {
        "total_nodes": G.number_of_nodes(),
        "total_edges": G.number_of_edges(),
        "density": round(nx.density(G), 6),
        "communities_count": len(communities_list),
        "avg_clustering": round(nx.average_clustering(G_undirected) if G_undirected.number_of_edges() > 0 else 0, 4),
    }

    return {
        "nodes": sorted(nodes, key=lambda n: n["metrics"]["influence_score"], reverse=True),
        "edges": edges,
        "communities": communities_list,
        "stats": stats,
    }


def get_top_influencers(graph_data: dict, top_n: int = 20) -> list[dict]:
    """Retorna los top influenciadores del grafo."""
    nodes = graph_data.get("nodes", [])
    # Filtrar solo usuarios (no entidades)
    users = [n for n in nodes if n.get("type") != "entity"]
    return users[:top_n]


def detect_echo_chambers(graph_data: dict) -> list[dict]:
    """Identifica echo chambers: comunidades con sentimiento homogeneo.

    Returns: [{
        "community_id": int,
        "size": int,
        "avg_sentiment": float,
        "sentiment_homogeneity": float,  # 0-1, 1 = todo igual
        "top_members": [str],
        "is_echo_chamber": bool,
    }]
    """
    communities = graph_data.get("communities", [])
    nodes_map = {n["id"]: n for n in graph_data.get("nodes", [])}

    results = []
    for i, community in enumerate(communities):
        if len(community) < 3:
            continue

        sentiments = []
        for member in community:
            node = nodes_map.get(member, {})
            avg_sent = node.get("metrics", {}).get("avg_sentiment", 0)
            sentiments.append(avg_sent)

        if not sentiments:
            continue

        avg = sum(sentiments) / len(sentiments)
        variance = sum((s - avg) ** 2 for s in sentiments) / len(sentiments)
        homogeneity = 1.0 - min(math.sqrt(variance), 1.0)

        # Top members by influence
        community_nodes = [(nodes_map.get(m, {}), m) for m in community]
        community_nodes.sort(
            key=lambda x: x[0].get("metrics", {}).get("influence_score", 0),
            reverse=True,
        )
        top_members = [m for _, m in community_nodes[:5]]

        results.append({
            "community_id": i,
            "size": len(community),
            "avg_sentiment": round(avg, 3),
            "sentiment_homogeneity": round(homogeneity, 3),
            "top_members": top_members,
            "is_echo_chamber": homogeneity > 0.7 and len(community) >= 5,
        })

    return sorted(results, key=lambda x: x["size"], reverse=True)


def get_bridge_accounts(graph_data: dict, top_n: int = 10) -> list[dict]:
    """Identifica cuentas puente: alta betweenness, conectan comunidades diferentes."""
    nodes = graph_data.get("nodes", [])
    bridges = [
        n for n in nodes
        if n.get("metrics", {}).get("betweenness", 0) > 0.01
        and n.get("type") != "entity"
    ]
    bridges.sort(key=lambda n: n["metrics"]["betweenness"], reverse=True)
    return bridges[:top_n]


def _calculate_influence_score(
    pagerank: float,
    betweenness: float,
    in_degree: int,
    follower_count: int,
    engagement: int,
) -> float:
    """Calcula score de influencia combinando multiples metricas."""
    # Normalizar y ponderar
    pr_score = min(pagerank * 1000, 1.0)  # PageRank normalizado
    bt_score = min(betweenness * 10, 1.0)
    degree_score = min(in_degree / 100, 1.0)
    follower_score = min(math.log10(max(follower_count, 1)) / 7, 1.0)  # log scale, max ~10M
    engagement_score = min(math.log10(max(engagement, 1)) / 5, 1.0)

    return (
        pr_score * 0.3 +
        bt_score * 0.15 +
        degree_score * 0.2 +
        follower_score * 0.2 +
        engagement_score * 0.15
    )


def _build_simple_graph(comments: list[dict]) -> dict:
    """Fallback sin NetworkX: construye grafo simple."""
    import re
    interactions = defaultdict(lambda: defaultdict(int))
    node_data = defaultdict(lambda: {"post_count": 0, "engagement": 0})

    for c in comments:
        author = c.get("author", "").strip()
        if not author:
            continue
        node_data[author]["post_count"] += 1
        node_data[author]["engagement"] += c.get("engagement_score", 0) or 0

        mentions = re.findall(r'@(\w+)', c.get("text", ""))
        for m in mentions:
            m = f"@{m}"
            if m != author:
                interactions[author][m] += 1

    nodes = [
        {"id": a, "label": a, "metrics": {"post_count": d["post_count"], "engagement": d["engagement"], "influence_score": d["engagement"] / max(d["post_count"], 1)}}
        for a, d in node_data.items()
    ]
    edges = [
        {"source": src, "target": tgt, "weight": w, "type": "mention"}
        for src, targets in interactions.items()
        for tgt, w in targets.items()
    ]

    return {
        "nodes": sorted(nodes, key=lambda n: n["metrics"]["influence_score"], reverse=True),
        "edges": edges,
        "communities": [],
        "stats": {"total_nodes": len(nodes), "total_edges": len(edges)},
    }
