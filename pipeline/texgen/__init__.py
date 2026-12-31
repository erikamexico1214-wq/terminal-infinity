"""Procedural PBR surfaces for TERMINAL infinity. Entry point: pipeline/textures.py.

core.py      periodic maths every surface is built from (noise, packing, drawing, occlusion, normals)
webp.py      WebP encoder tuned for normal/roughness maps, with a byte budget per file
floors.py    terrazzo, stone, ceramic, rubber, concrete, asphalt
carpets.py   the two carpets (pattern design + tufted pile)
ceiling.py   mineral-fibre ceiling, perforated metal
walls.py     paint, plaster, laminate, plastic, steel, wood
soft.py      leather, seat fabric, velvet, paper
wear.py      the overlay masks: scuffs, stains, fingerprints
check.py     seam and repeat images, statistics, Cycles test renders
"""
