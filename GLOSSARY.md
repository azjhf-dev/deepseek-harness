# Glossary

Locked terms for this fork's agent skills and rules. Use the term on the left. The `_Avoid_` line lists words that mean something else here, and `rules.mjs check` flags them in skill and rule files.

**Slip**:
A recorded case where a model broke an invariant that was written down. Two slips on one rule means the prompt reminder gets replaced by a check.
_Avoid_: incident

**Rule**:
One entry in `.agents/rules/rules.json`: an invariant with a machine check and a severity.
_Avoid_: guideline

**Check**:
The code that decides pass or fail for one rule. It runs without a model.
_Avoid_: validator

**Source trust tier**:
The ceiling on confidence for facts taken from one artifact: primary, secondary or anonymous.
_Avoid_: reliability score

**Packet**:
One bounded unit of agent work with an outcome, a scope, a validation gate and a stop condition.
_Avoid_: work item
