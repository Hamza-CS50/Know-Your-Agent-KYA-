name: Feature request
description: Propose an improvement to KYA
labels: ["enhancement"]
body:
  - type: textarea
    id: problem
    attributes:
      label: Problem or use case
      description: What operational or security workflow does this solve?
    validations:
      required: true
  - type: textarea
    id: proposal
    attributes:
      label: Proposed solution
      description: Describe the API, data model, or UI behavior you envision.
    validations:
      required: true
  - type: textarea
    id: security
    attributes:
      label: Security / policy considerations
      description: Any RBAC, tenant isolation, audit logging, or cryptographic impact?
