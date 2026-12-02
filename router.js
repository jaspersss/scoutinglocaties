/**
 * KazNav Client-Side Router (A* over OSM highway graph)
 */

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function findNearestNode(nodes, lat, lon) {
  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const d = haversineMeters(lat, lon, nodes[i][0], nodes[i][1]);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return { index: bestIdx, dist: bestDist };
}

function computeRoute(roads, startLat, startLon, endLat, endLon) {
  const directDist = Math.round(haversineMeters(startLat, startLon, endLat, endLon));

  if (!roads || !roads.nodes || roads.nodes.length === 0 || !roads.edges || roads.edges.length === 0) {
    return {
      path: [
        [startLat, startLon],
        [endLat, endLon],
      ],
      distance_m: directDist,
      fallback: true,
    };
  }

  const { nodes, edges } = roads;
  const startSnap = findNearestNode(nodes, startLat, startLon);
  const endSnap = findNearestNode(nodes, endLat, endLon);

  if (startSnap.index === -1 || endSnap.index === -1) {
    return {
      path: [
        [startLat, startLon],
        [endLat, endLon],
      ],
      distance_m: directDist,
      fallback: true,
    };
  }

  // Build adjacency list (undirected for internal base navigation)
  const adj = Array.from({ length: nodes.length }, () => []);
  for (let i = 0; i < edges.length; i++) {
    const [u, v, w] = edges[i];
    adj[u].push([v, w]);
    adj[v].push([u, w]);
  }

  const startIdx = startSnap.index;
  const endIdx = endSnap.index;

  // A* search
  const gScore = new Float64Array(nodes.length).fill(Infinity);
  const fScore = new Float64Array(nodes.length).fill(Infinity);
  const cameFrom = new Int32Array(nodes.length).fill(-1);
  const closed = new Uint8Array(nodes.length);

  gScore[startIdx] = 0;
  fScore[startIdx] = haversineMeters(
    nodes[startIdx][0],
    nodes[startIdx][1],
    nodes[endIdx][0],
    nodes[endIdx][1]
  );

  // Simple binary min-heap for open set
  const heap = [[fScore[startIdx], startIdx]];
  const pushHeap = (item) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const popHeap = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      const n = heap.length;
      while (true) {
        let smallest = i;
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        if (l < n && heap[l][0] < heap[smallest][0]) smallest = l;
        if (r < n && heap[r][0] < heap[smallest][0]) smallest = r;
        if (smallest === i) break;
        [heap[i], heap[smallest]] = [heap[smallest], heap[i]];
        i = smallest;
      }
    }
    return top;
  };

  let found = false;
  while (heap.length > 0) {
    const [, current] = popHeap();
    if (current === endIdx) {
      found = true;
      break;
    }
    if (closed[current]) continue;
    closed[current] = 1;

    const neighbors = adj[current];
    for (let i = 0; i < neighbors.length; i++) {
      const [neighbor, weight] = neighbors[i];
      if (closed[neighbor]) continue;
      const tentativeG = gScore[current] + weight;
      if (tentativeG < gScore[neighbor]) {
        cameFrom[neighbor] = current;
        gScore[neighbor] = tentativeG;
        const h = haversineMeters(
          nodes[neighbor][0],
          nodes[neighbor][1],
          nodes[endIdx][0],
          nodes[endIdx][1]
        );
        fScore[neighbor] = tentativeG + h;
        pushHeap([fScore[neighbor], neighbor]);
      }
    }
  }

  if (!found) {
    return {
      path: [
        [startLat, startLon],
        [endLat, endLon],
      ],
      distance_m: directDist,
      fallback: true,
    };
  }

  const path = [];
  let curr = endIdx;
  while (curr !== -1) {
    path.push(nodes[curr]);
    curr = cameFrom[curr];
  }
  path.reverse();

  // Prepend exact gate and append exact building centroid
  const fullPath = [[startLat, startLon], ...path, [endLat, endLon]];
  const totalDist = Math.round(gScore[endIdx] + startSnap.dist + endSnap.dist);

  return {
    path: fullPath,
    distance_m: totalDist,
    fallback: false,
  };
}
