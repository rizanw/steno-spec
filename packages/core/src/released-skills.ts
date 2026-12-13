// Fingerprints of every skill published in steno-spec 0.1.0 to 0.2.0. Those releases wrote no stamp, so for a project
// they set up these are the only way to tell a skill steno installed from one the user edited. Every later release
// stamps what it installs, so this list never grows.

/** Skill folder name → fingerprints of the versions released without a stamp. */
export const RELEASED_SKILLS: Readonly<Record<string, readonly string[]>> = {
  'steno-brainstorm': [
    '7b30a4461c8ef69f222a8c0584465c03a0fe63a9d2740bea11963e2b3e47909a',
    'af6fe97697c384db64eff97ff65927b21921376646a3968c4804afb21a948486',
  ],
  'steno-design': [
    '5be1bf66303e2628a94bd1df41004ae073bbbd88d1771478042198310b2599ca',
    '8b733e5e2303b02f60520b316d6e9119a172e36f280852929238e7daf9b1f5e1',
    'aeebc5e02c624745ca2782638fb7ca2509650728dbce6e873de1909b361b9fe1',
    'be8203c45e582b4b4cecc56d55d993fd2fd992dc67e842e3c4bfb84535073067',
  ],
  'steno-review': [
    '52d699df00909a3aeacd33fb9a0b2c349639aa6421701b9ba179c17c0e54fc79',
    '8e95291082cd58f9739666c1540e56e22c22f3cf9d9ef0893e2196de6fcb5b08',
    'ffdba991c964e49f7f4316345ed7fec8994981646e675fb8c59d47218adbec7b',
  ],
  'steno-run': [
    '081f951f1ba5f32c920c2fc84b01bf2f98b27244569a54d4821d16439a73113f',
    '205ff0351a981226ac0be8db52061278843d83e4ff95d9e86cb1c1859d0cbfde',
    '4818a59b393b20bf5ce0ff8b12204a20a0c46680844612f8df5325216911abc6',
  ],
  'steno-spec': [
    '5481b61df1573acc01f9954bb39dd7c468eb617084018f55b5a19078789290b5',
    '86dd32610db8efcb0ec48e93027977e3ada49b180c054aaa8e7f1dff25b91ab2',
    'f1d9ff3887f699ce84e97f3722e0bf1d45426105c76dcbd52d061ae533355b3c',
  ],
  'steno-steer': [
    '60c5545ac8904565cfdd4546aac5d20d78bb37cce5692308113260c761605974',
  ],
  'steno-tasks': [
    '3f055c21f023f91c240d649aa62387d82de808e2487c164026c6b9ab0d0bf47c',
    '57268277ae91713e42e8f5f9ff7e2cfeb26af6db69d5911a3048518fbea43fc1',
    'd29a30265942e390c07d6170d3f5e30506c0800b37091f69b7d3877cdd67dd69',
  ],
};
