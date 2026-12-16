import type { Feature, FeatureCollection, Geometry } from "geojson";

export type Trl3Kind = "node" | "test" | "link" | "area";
export type Trl3Properties = {
  id: string;
  kind: Trl3Kind;
  name: string;
  originalName: string;
  folder: string;
  description: string;
  testNumber?: number;
  distanceMeters?: number;
};
export type Trl3Feature = Feature<Geometry, Trl3Properties>;
export const trl3Data: FeatureCollection<Geometry, Trl3Properties> & { name: string } = {
  "type": "FeatureCollection",
  "name": "Campo experimental TRL3 · Alerta Mesh",
  "features": [
    {
      "type": "Feature",
      "id": "nodo-a",
      "properties": {
        "id": "nodo-a",
        "kind": "node",
        "name": "Nodo A",
        "originalName": "Nodo A",
        "folder": "Nodos",
        "description": "Nodo Fijo - de pruebas urbana"
      },
      "geometry": {
        "type": "Point",
        "coordinates": [
          -71.6769738,
          -35.4210736
        ]
      }
    },
    {
      "type": "Feature",
      "id": "nodo-c",
      "properties": {
        "id": "nodo-c",
        "kind": "node",
        "name": "Nodo C",
        "originalName": "Nodo C",
        "folder": "Nodos",
        "description": "Laboratorio multiuso - nodo fijo en Facultad de Arquitectura y Construcción"
      },
      "geometry": {
        "type": "Point",
        "coordinates": [
          -71.6782407,
          -35.4202607
        ]
      }
    },
    {
      "type": "Feature",
      "id": "nodo-d",
      "properties": {
        "id": "nodo-d",
        "kind": "node",
        "name": "Nodo D",
        "originalName": "Nodo D",
        "folder": "Nodos",
        "description": "Nodo Fijo en Living Lab - Ciencias Sociales"
      },
      "geometry": {
        "type": "Point",
        "coordinates": [
          -71.6772751,
          -35.4204601
        ]
      }
    },
    {
      "type": "Feature",
      "id": "nodo-e",
      "properties": {
        "id": "nodo-e",
        "kind": "node",
        "name": "Nodo E",
        "originalName": "Nodo E",
        "folder": "Nodos",
        "description": "Nodo Facultad de Ingenieria - InnovaLab"
      },
      "geometry": {
        "type": "Point",
        "coordinates": [
          -71.6767183,
          -35.4205562
        ]
      }
    },
    {
      "type": "Feature",
      "id": "prueba-1",
      "properties": {
        "id": "prueba-1",
        "kind": "test",
        "name": "Prueba 1",
        "originalName": "Prueba 1",
        "folder": "PRUEBAS TRL3 COBERTURA PUNTO FIJO-PUNTO MOVIL",
        "description": "Posición móvil registrada durante el campo experimental TRL3.",
        "testNumber": 1
      },
      "geometry": {
        "type": "Point",
        "coordinates": [
          -71.678057,
          -35.420804
        ]
      }
    },
    {
      "type": "Feature",
      "id": "prueba-2",
      "properties": {
        "id": "prueba-2",
        "kind": "test",
        "name": "Prueba 2",
        "originalName": "Prueba 2",
        "folder": "PRUEBAS TRL3 COBERTURA PUNTO FIJO-PUNTO MOVIL",
        "description": "Posición móvil registrada durante el campo experimental TRL3.",
        "testNumber": 2
      },
      "geometry": {
        "type": "Point",
        "coordinates": [
          -71.678631,
          -35.420593
        ]
      }
    },
    {
      "type": "Feature",
      "id": "prueba-3",
      "properties": {
        "id": "prueba-3",
        "kind": "test",
        "name": "Prueba 3",
        "originalName": "Prueba 3",
        "folder": "PRUEBAS TRL3 COBERTURA PUNTO FIJO-PUNTO MOVIL",
        "description": "Posición móvil registrada durante el campo experimental TRL3.",
        "testNumber": 3
      },
      "geometry": {
        "type": "Point",
        "coordinates": [
          -71.679096,
          -35.420334
        ]
      }
    },
    {
      "type": "Feature",
      "id": "prueba-4",
      "properties": {
        "id": "prueba-4",
        "kind": "test",
        "name": "Prueba 4",
        "originalName": "Prueba 4",
        "folder": "PRUEBAS TRL3 COBERTURA PUNTO FIJO-PUNTO MOVIL",
        "description": "Posición móvil registrada durante el campo experimental TRL3.",
        "testNumber": 4
      },
      "geometry": {
        "type": "Point",
        "coordinates": [
          -71.679209,
          -35.420253
        ]
      }
    },
    {
      "type": "Feature",
      "id": "prueba-5",
      "properties": {
        "id": "prueba-5",
        "kind": "test",
        "name": "Prueba 5",
        "originalName": "Prueba 5",
        "folder": "PRUEBAS TRL3 COBERTURA PUNTO FIJO-PUNTO MOVIL",
        "description": "Posición móvil registrada durante el campo experimental TRL3.",
        "testNumber": 5
      },
      "geometry": {
        "type": "Point",
        "coordinates": [
          -71.679697,
          -35.419982
        ]
      }
    },
    {
      "type": "Feature",
      "id": "prueba-6",
      "properties": {
        "id": "prueba-6",
        "kind": "test",
        "name": "Prueba 6",
        "originalName": "Prueba 6",
        "folder": "PRUEBAS TRL3 COBERTURA PUNTO FIJO-PUNTO MOVIL",
        "description": "Posición móvil registrada durante el campo experimental TRL3.",
        "testNumber": 6
      },
      "geometry": {
        "type": "Point",
        "coordinates": [
          -71.68134,
          -35.419943
        ]
      }
    },
    {
      "type": "Feature",
      "id": "prueba-7",
      "properties": {
        "id": "prueba-7",
        "kind": "test",
        "name": "Prueba 7",
        "originalName": "Prueba 7",
        "folder": "PRUEBAS TRL3 COBERTURA PUNTO FIJO-PUNTO MOVIL",
        "description": "Posición móvil registrada durante el campo experimental TRL3.",
        "testNumber": 7
      },
      "geometry": {
        "type": "Point",
        "coordinates": [
          -71.681932,
          -35.419187
        ]
      }
    },
    {
      "type": "Feature",
      "id": "prueba-8",
      "properties": {
        "id": "prueba-8",
        "kind": "test",
        "name": "Prueba 8",
        "originalName": "Prueba 8",
        "folder": "PRUEBAS TRL3 COBERTURA PUNTO FIJO-PUNTO MOVIL",
        "description": "Posición móvil registrada durante el campo experimental TRL3.",
        "testNumber": 8
      },
      "geometry": {
        "type": "Point",
        "coordinates": [
          -71.681909,
          -35.418603
        ]
      }
    },
    {
      "type": "Feature",
      "id": "prueba-9",
      "properties": {
        "id": "prueba-9",
        "kind": "test",
        "name": "Prueba 9",
        "originalName": "Prueba 9",
        "folder": "PRUEBAS TRL3 COBERTURA PUNTO FIJO-PUNTO MOVIL",
        "description": "Posición móvil registrada durante el campo experimental TRL3.",
        "testNumber": 9
      },
      "geometry": {
        "type": "Point",
        "coordinates": [
          -71.681598,
          -35.417853
        ]
      }
    },
    {
      "type": "Feature",
      "id": "enlace-1",
      "properties": {
        "id": "enlace-1",
        "kind": "link",
        "name": "Cobertura 1",
        "originalName": "Cobertura 1",
        "folder": "Campo experimental",
        "description": "Trayecto geométrico asociado a la Prueba 1. Distancia calculada entre extremos: 96.4 m.",
        "testNumber": 1,
        "distanceMeters": 96.4
      },
      "geometry": {
        "type": "LineString",
        "coordinates": [
          [
            -71.67702943888564,
            -35.42098360245653
          ],
          [
            -71.67806903694643,
            -35.42079763742984
          ]
        ]
      }
    },
    {
      "type": "Feature",
      "id": "enlace-2",
      "properties": {
        "id": "enlace-2",
        "kind": "link",
        "name": "Cobertura 2",
        "originalName": "Cobertura 2",
        "folder": "Campo experimental",
        "description": "Trayecto geométrico asociado a la Prueba 2. Distancia calculada entre extremos: 157.4 m.",
        "testNumber": 2,
        "distanceMeters": 157.4
      },
      "geometry": {
        "type": "LineString",
        "coordinates": [
          [
            -71.67697994997272,
            -35.4209836072481
          ],
          [
            -71.67865362861359,
            -35.42060561765874
          ]
        ]
      }
    },
    {
      "type": "Feature",
      "id": "enlace-3",
      "properties": {
        "id": "enlace-3",
        "kind": "link",
        "name": "Cobertura 3",
        "originalName": "Cobertura 3",
        "folder": "Campo experimental",
        "description": "Trayecto geométrico asociado a la Prueba 3. Distancia calculada entre extremos: 206.2 m.",
        "testNumber": 3,
        "distanceMeters": 206.2
      },
      "geometry": {
        "type": "LineString",
        "coordinates": [
          [
            -71.6769383431853,
            -35.42097465160656
          ],
          [
            -71.67908008981242,
            -35.42034926258034
          ]
        ]
      }
    },
    {
      "type": "Feature",
      "id": "enlace-4",
      "properties": {
        "id": "enlace-4",
        "kind": "link",
        "name": "Cobertura 4",
        "originalName": "Cobertura 4",
        "folder": "Campo experimental",
        "description": "Trayecto geométrico asociado a la Prueba 4. Distancia calculada entre extremos: 215.6 m.",
        "testNumber": 4,
        "distanceMeters": 215.6
      },
      "geometry": {
        "type": "LineString",
        "coordinates": [
          [
            -71.67698855954343,
            -35.42099567076618
          ],
          [
            -71.67919155102057,
            -35.42026405101318
          ]
        ]
      }
    },
    {
      "type": "Feature",
      "id": "enlace-5",
      "properties": {
        "id": "enlace-5",
        "kind": "link",
        "name": "Cobertura 5",
        "originalName": "Cobertura 5",
        "folder": "Campo experimental",
        "description": "Trayecto geométrico asociado a la Prueba 5. Distancia calculada entre extremos: 267.6 m.",
        "testNumber": 5,
        "distanceMeters": 267.6
      },
      "geometry": {
        "type": "LineString",
        "coordinates": [
          [
            -71.67698861951072,
            -35.42098050395317
          ],
          [
            -71.67968483454483,
            -35.41999979376973
          ]
        ]
      }
    },
    {
      "type": "Feature",
      "id": "enlace-6",
      "properties": {
        "id": "enlace-6",
        "kind": "link",
        "name": "Cobertura 6",
        "originalName": "Cobertura 6",
        "folder": "Campo experimental",
        "description": "Trayecto geométrico asociado a la Prueba 6. Distancia calculada entre extremos: 405.8 m.",
        "testNumber": 6,
        "distanceMeters": 405.8
      },
      "geometry": {
        "type": "LineString",
        "coordinates": [
          [
            -71.67700737857936,
            -35.42093499554832
          ],
          [
            -71.68131263840863,
            -35.41993040054817
          ]
        ]
      }
    },
    {
      "type": "Feature",
      "id": "enlace-7",
      "properties": {
        "id": "enlace-7",
        "kind": "link",
        "name": "Cobertura 7",
        "originalName": "Cobertura 7",
        "folder": "Campo experimental",
        "description": "Trayecto geométrico asociado a la Prueba 7. Distancia calculada entre extremos: 494.7 m.",
        "testNumber": 7,
        "distanceMeters": 494.7
      },
      "geometry": {
        "type": "LineString",
        "coordinates": [
          [
            -71.67695147775635,
            -35.42097547019067
          ],
          [
            -71.6819445712619,
            -35.41917593724144
          ]
        ]
      }
    },
    {
      "type": "Feature",
      "id": "enlace-8",
      "properties": {
        "id": "enlace-8",
        "kind": "link",
        "name": "Cobertura 8",
        "originalName": "Cobertura 8",
        "folder": "Campo experimental",
        "description": "Trayecto geométrico asociado a la Prueba 8. Distancia calculada entre extremos: 520.7 m.",
        "testNumber": 8,
        "distanceMeters": 520.7
      },
      "geometry": {
        "type": "LineString",
        "coordinates": [
          [
            -71.67693259055991,
            -35.42101098065462
          ],
          [
            -71.68188051363823,
            -35.41862952927115
          ]
        ]
      }
    },
    {
      "type": "Feature",
      "id": "enlace-9",
      "properties": {
        "id": "enlace-9",
        "kind": "link",
        "name": "Cobertura 9",
        "originalName": "Cobertura 9",
        "folder": "Campo experimental",
        "description": "Trayecto geométrico asociado a la Prueba 9. Distancia calculada entre extremos: 546.0 m.",
        "testNumber": 9,
        "distanceMeters": 546.0
      },
      "geometry": {
        "type": "LineString",
        "coordinates": [
          [
            -71.67698340148178,
            -35.4210504225779
          ],
          [
            -71.6815803001785,
            -35.41787561766827
          ]
        ]
      }
    },
    {
      "type": "Feature",
      "id": "area-campus",
      "properties": {
        "id": "area-campus",
        "kind": "area",
        "name": "Cobertura 0 · Campus Alameda",
        "originalName": "Cobertura 0 Alerta Mesh- en Campus Alameda-Autónoma (Lab Arquitectura, CCSS, ING. CIVIl",
        "folder": "PRUEBAS TRL3 COBERTURA PUNTO FIJO-PUNTO MOVIL",
        "description": "Área experimental delimitada en el archivo KML para Campus Alameda."
      },
      "geometry": {
        "type": "Polygon",
        "coordinates": [
          [
            [
              -71.67789440473396,
              -35.41978139204423
            ],
            [
              -71.6779797772192,
              -35.41981242002803
            ],
            [
              -71.67806100662341,
              -35.41985011783078
            ],
            [
              -71.678137310663,
              -35.41989412240202
            ],
            [
              -71.67820795448837,
              -35.41994400995368
            ],
            [
              -71.67827225776085,
              -35.41999930004135
            ],
            [
              -71.67832960120478,
              -35.42005946019129
            ],
            [
              -71.67837943257145,
              -35.42012391102834
            ],
            [
              -71.67842127195755,
              -35.42019203185572
            ],
            [
              -71.67845471642693,
              -35.42026316663263
            ],
            [
              -71.67847944389106,
              -35.42033663029227
            ],
            [
              -71.67849521621096,
              -35.42041171533944
            ],
            [
              -71.67850188149055,
              -35.4204876986641
            ],
            [
              -71.67849937553953,
              -35.42056384850528
            ],
            [
              -71.67848772249161,
              -35.4206394314984
            ],
            [
              -71.67846703457201,
              -35.4207137197379
            ],
            [
              -71.67843751101668,
              -35.42078599778745
            ],
            [
              -71.67839943615361,
              -35.42085556956989
            ],
            [
              -71.67835317666454,
              -35.42092176507095
            ],
            [
              -71.67829917805365,
              -35.42098394679175
            ],
            [
              -71.67823796035708,
              -35.42104151588834
            ],
            [
              -71.6781701131347,
              -35.42109391793884
            ],
            [
              -71.67809628979236,
              -35.42114064828286
            ],
            [
              -71.6780172012892,
              -35.42118125688165
            ],
            [
              -71.67793360929075,
              -35.42121535265218
            ],
            [
              -71.67784631883362,
              -35.42124260723357
            ],
            [
              -71.67775617057266,
              -35.4212627581493
            ],
            [
              -71.6776640326849,
              -35.42127561133501
            ],
            [
              -71.67757079250856,
              -35.42128104300753
            ],
            [
              -71.67747734799751,
              -35.42127900085685
            ],
            [
              -71.67738459907348,
              -35.42126950455002
            ],
            [
              -71.6772934389593,
              -35.42125264554166
            ],
            [
              -71.67720474557669,
              -35.42122858619324
            ],
            [
              -71.67711937309144,
              -35.42119755820944
            ],
            [
              -71.67703814368724,
              -35.42115986040668
            ],
            [
              -71.67696183964765,
              -35.42111585583545
            ],
            [
              -71.67689119582228,
              -35.42106596828378
            ],
            [
              -71.6768268925498,
              -35.42101067819611
            ],
            [
              -71.67676954910587,
              -35.42095051804618
            ],
            [
              -71.6767197177392,
              -35.42088606720912
            ],
            [
              -71.6766778783531,
              -35.42081794638175
            ],
            [
              -71.67664443388372,
              -35.42074681160484
            ],
            [
              -71.67661970641959,
              -35.4206733479452
            ],
            [
              -71.67660393409969,
              -35.42059826289803
            ],
            [
              -71.6765972688201,
              -35.42052227957337
            ],
            [
              -71.67659977477112,
              -35.42044612973218
            ],
            [
              -71.67661142781904,
              -35.42037054673906
            ],
            [
              -71.67663211573864,
              -35.42029625849956
            ],
            [
              -71.67666163929397,
              -35.42022398045002
            ],
            [
              -71.67669971415704,
              -35.42015440866757
            ],
            [
              -71.6767459736461,
              -35.42008821316652
            ],
            [
              -71.676799972257,
              -35.42002603144572
            ],
            [
              -71.67686118995357,
              -35.41996846234913
            ],
            [
              -71.67692903717595,
              -35.41991606029863
            ],
            [
              -71.67700286051829,
              -35.41986932995461
            ],
            [
              -71.67708194902146,
              -35.41982872135582
            ],
            [
              -71.6771655410199,
              -35.41979462558528
            ],
            [
              -71.67725283147703,
              -35.41976737100389
            ],
            [
              -71.67734297973799,
              -35.41974722008817
            ],
            [
              -71.67743511762575,
              -35.41973436690245
            ],
            [
              -71.67752835780209,
              -35.41972893522994
            ],
            [
              -71.67762180231314,
              -35.41973097738062
            ],
            [
              -71.67771455123717,
              -35.41974047368745
            ],
            [
              -71.67780571135135,
              -35.4197573326958
            ],
            [
              -71.67789440473396,
              -35.41978139204423
            ]
          ]
        ]
      }
    },
    {
      "type": "Feature",
      "id": "area-comunicacion-base",
      "properties": {
        "id": "area-comunicacion-base",
        "kind": "area",
        "name": "Comunicación base",
        "originalName": "Comunicación base",
        "folder": "Campo experimental",
        "description": "Área de comunicación base delimitada en el archivo KML."
      },
      "geometry": {
        "type": "Polygon",
        "coordinates": [
          [
            [
              -71.67830327910328,
              -35.42010634821067
            ],
            [
              -71.67830327910328,
              -35.42068472538038
            ],
            [
              -71.67664716485189,
              -35.42068472538038
            ],
            [
              -71.67664716485189,
              -35.42010634821067
            ],
            [
              -71.67830327910328,
              -35.42010634821067
            ]
          ]
        ]
      }
    }
  ]
};

export const trl3KindLabels: Record<Trl3Kind, string> = {
  node: "Nodos fijos",
  test: "Pruebas móviles",
  link: "Enlaces",
  area: "Áreas",
};

export const trl3Stats = (["node", "test", "link", "area"] as const).map(kind => ({
  kind,
  count: trl3Data.features.filter(feature => feature.properties.kind === kind).length,
}));
