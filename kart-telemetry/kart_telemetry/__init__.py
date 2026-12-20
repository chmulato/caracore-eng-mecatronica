"""Nucleo do MVP de telemetria serial $CCK do kart da Rebeldia.

100% local: stdlib apenas (sqlite3, json, csv, re). Zero nuvem, zero token,
zero telemetria remota. O contrato da linha vive em parser.py.
"""
__all__ = ["parser", "store", "simulator"]
__versao = "0.1.0"
