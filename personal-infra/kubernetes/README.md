# Kubernetes learning environment (k3s)

k3s is a small, CNCF-certified Kubernetes distribution (Apache-2.0). It runs in the **experimental tier only**
([ADR 0006](../docs/decisions/0006-kubernetes-is-a-lab.md)): no existing app is moved onto it, nothing personal is stored in
it, and it can be wiped at any time.

| Path | What |
|---|---|
| [k3s/install.md](k3s/install.md) | Install on a lab VM; remove and rebuild |
| [apps/hello/](apps/hello/) | A first app with the habits worth learning early: its own namespace, resource limits, a quota, health probes, a default-deny network policy, non-root containers |

## Before the server arrives

Practise on the workstation or the Mac with k3d (k3s inside Docker):
```bash
k3d cluster create lab --agents 1
kubectl apply -k apps/hello
kubectl -n hello get pods,svc
k3d cluster delete lab
```

## Learning path (suggested)

1. Pods, Deployments, Services; `kubectl describe` and `logs`; break a probe on purpose and watch the restarts.
2. Namespaces, ResourceQuotas and LimitRanges; NetworkPolicies (k3s enforces them with its built-in controller).
3. Ingress with Traefik (bundled with k3s), then cert-manager with a staging issuer.
4. Kustomize overlays (`base/` vs `lab/`); then Helm for a third-party chart.
5. GitOps: Flux or Argo CD reconciling `kubernetes/` from this repo.
6. Multi-node: add a second lab VM as an agent; drain and cordon it.
7. Optional: copy Intake Grid's container into the lab to practise, with a throwaway database. Production stays on Render.
