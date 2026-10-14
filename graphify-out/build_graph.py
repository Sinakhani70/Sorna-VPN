import json
from pathlib import Path
from graphify.build import build_from_json
from graphify.cluster import cluster, score_all
from graphify.analyze import god_nodes, surprising_connections, suggest_questions
from graphify.report import generate
from graphify.export import to_json
from graphify.diagnostics import diagnose_extraction, format_diagnostic_report
from graphify.detect import save_manifest

root = Path.cwd()
out = root / 'graphify-out'
ast = json.loads((out / '.graphify_ast.json').read_text(encoding='utf-8'))
sem = json.loads((out / '.graphify_semantic.json').read_text(encoding='utf-8'))
extraction = {'nodes': ast['nodes'] + sem['nodes'], 'edges': ast['edges'] + sem['edges'], 'hyperedges': [], 'input_tokens': 0, 'output_tokens': 0}
(out / '.graphify_extract.json').write_text(json.dumps(extraction), encoding='utf-8')
G = build_from_json(extraction, root=str(root), directed=False)
if not G.number_of_nodes():
    raise SystemExit('Empty graph')
communities = cluster(G)
cohesion = score_all(G, communities)
labels = {}
for cid, ids in communities.items():
    files = [G.nodes[n].get('source_file', '') for n in ids]
    counts = {}
    for f in files:
        stem = Path(f).stem
        if stem:
            counts[stem] = counts.get(stem, 0) + 1
    labels[cid] = max(counts, key=counts.get) if counts else 'Shared application concepts'
gods = god_nodes(G)
surprises = surprising_connections(G, communities)
questions = suggest_questions(G, communities, labels)
if not to_json(G, communities, str(out / 'graph.json'), community_labels=labels):
    raise SystemExit('Graph export refused')
detection = json.loads((out / '.graphify_detect.json').read_text(encoding='utf-8'))
report = generate(G, communities, cohesion, labels, gods, surprises, detection, {'input': 0, 'output': 0}, str(root), suggested_questions=questions)
report += '\n\nSemantic extraction used a host subagent; provider token usage was unavailable. Zero counters mean unmeasured, not zero cost. Graph indexes the current detected code corpus and installer documentation; graph structure is not deployment validation.\n'
(out / 'GRAPH_REPORT.md').write_text(report, encoding='utf-8')
(out / '.graphify_labels.json').write_text(json.dumps({str(k):v for k,v in labels.items()}), encoding='utf-8')
(out / '.graphify_analysis.json').write_text(json.dumps({'communities':communities,'cohesion':cohesion,'gods':gods,'surprises':surprises,'questions':questions}), encoding='utf-8')
print(format_diagnostic_report(diagnose_extraction(extraction, directed=False, root=str(root))))
save_manifest(detection['files'], root=str(root))
(out / 'cost.json').write_text(json.dumps({'input_tokens':None,'output_tokens':None,'note':'Host subagent usage unavailable; AST extraction is local.'}), encoding='utf-8')
print(f'Graph: {len(G)} nodes, {G.number_of_edges()} edges, {len(communities)} communities')

