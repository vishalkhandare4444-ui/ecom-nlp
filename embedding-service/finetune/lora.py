"""LoRA by hand, for a BERT-style encoder: each attention query and value matrix W keeps its weights frozen and gets
a trained low-rank addition, W x + (alpha / r) B A x. B starts at zero, so training starts from the original model."""

import json
import math
from pathlib import Path

import torch
from safetensors.torch import load_file
from torch import nn


class LoRALinear(nn.Module):
    def __init__(self, base: nn.Linear, r: int, alpha: int, dropout: float):
        super().__init__()
        self.base = base.requires_grad_(False)
        self.a = nn.Parameter(torch.empty(r, base.in_features, device=base.weight.device))
        self.b = nn.Parameter(torch.zeros(base.out_features, r, device=base.weight.device))
        nn.init.kaiming_uniform_(self.a, a=math.sqrt(5))
        self.scale = alpha / r
        self.dropout = nn.Dropout(dropout)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.base(x) + self.scale * (self.dropout(x) @ self.a.T @ self.b.T)

    @torch.no_grad()
    def merged(self) -> nn.Linear:
        self.base.weight += self.scale * (self.b @ self.a)
        return self.base


def add_lora(encoder: nn.Module, r: int = 8, alpha: int = 16, dropout: float = 0.05) -> list[nn.Parameter]:
    """Freeze the encoder and add LoRA to its attention. Returns the trainable parameters."""
    encoder.requires_grad_(False)
    for layer in encoder.encoder.layer:
        attention = layer.attention.self
        attention.query = LoRALinear(attention.query, r, alpha, dropout)
        attention.value = LoRALinear(attention.value, r, alpha, dropout)
    return [p for p in encoder.parameters() if p.requires_grad]


def adapter(encoder: nn.Module) -> dict[str, torch.Tensor]:
    """Only what was trained: a few hundred kilobytes, not the whole model."""
    return {n: p.detach().cpu().contiguous() for n, p in encoder.named_parameters() if p.requires_grad}


def merge(encoder: nn.Module) -> None:
    """Fold the additions into the weights, so inference costs what it did before."""
    for layer in encoder.encoder.layer:
        attention = layer.attention.self
        attention.query, attention.value = attention.query.merged(), attention.value.merged()


def load_adapter(encoder: nn.Module, weights: dict[str, torch.Tensor], r: int, alpha: int) -> None:
    add_lora(encoder, r, alpha, dropout=0.0)
    missing = set(adapter(encoder)) ^ set(weights)
    if missing:
        raise ValueError(f"the adapter doesn't fit this model: {sorted(missing)[:3]}")
    encoder.load_state_dict(weights, strict=False)
    merge(encoder)


def load_from(encoder: nn.Module, folder: Path, base_model: str) -> None:
    config = json.loads((folder / "config.json").read_text())
    if config["base_model"] != base_model:
        raise ValueError(f"the adapter was trained on {config['base_model']}, not {base_model}")
    load_adapter(encoder, load_file(folder / "adapter.safetensors"), config["rank"], config["alpha"])
