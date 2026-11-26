## Description

<!-- Résumez brièvement l'objectif de cette PR (format du titre : feat:, fix:, ci:, docs:, chore:) -->

## Type de changement

- [ ] `feat:` Nouvelle fonctionnalité
- [ ] `fix:` Correction de bogue
- [ ] `ci:` Pipeline / Docker / automatisation
- [ ] `docs:` Documentation
- [ ] `chore:` Maintenance / outillage

## Checklist « Definition of Done »

- [ ] Les tests couvrant le changement sont ajoutés ; la CI est entièrement verte.
- [ ] Les seuils de couverture (80 % backend, 70 % frontend) sont respectés.
- [ ] `docs/openapi.yaml` est à jour si l'API change.
- [ ] Toute migration est rétrocompatible (*expand / contract*) et ne modifie pas une migration existante.
- [ ] Aucun secret, jeton ou mot de passe n'apparaît dans le code, les tests ou les logs.
- [ ] Le `README.md` ou le `docs/runbook.md` est mis à jour si l'exploitation est impactée.
- [ ] La PR sera fusionnée en squash avec un titre au format *Conventional Commits*.
