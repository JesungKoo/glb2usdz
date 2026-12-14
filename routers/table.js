const express = require('express');
const { exec } = require('child_process');
const fs = require('fs');
const { createCanvas } = require('canvas');

// three.js and its GLTFExporter are ES modules, so they are loaded with import().
// Both come from the same 'three' instance.
const threeReady = Promise.all([
  import('three'),
  import('three/addons/exporters/GLTFExporter.js'),
]).then(([THREE, { GLTFExporter }]) => ({ THREE, GLTFExporter }));

// Minimal FileReader for GLTFExporter, built on Node's own Blob.
class FileReader {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      if (this.onloadend) this.onloadend();
    });
  }

  readAsDataURL(blob) {
    blob.arrayBuffer().then((buffer) => {
      const type = blob.type || 'application/octet-stream';
      this.result = `data:${type};base64,${Buffer.from(buffer).toString('base64')}`;
      if (this.onloadend) this.onloadend();
    });
  }
}

// Patch global scope to imitate browser environment.
global.window = global;
global.FileReader = FileReader;
global.document = {
  createElement: (nodeName) => {
    if (nodeName !== 'canvas') throw new Error(`Cannot create node ${nodeName}`);
    // This isn't working — currently need to avoid toBlob(), so export to embedded .gltf not .glb.
    return createCanvas(256, 256);
  }
};

const router = express.Router();

router.route('/')
  .get((req, res) => {
    res.render('table');
  })

router.route('/output')
  .get((req, res) => {
    res.send('heelo');
  })
  .post((req, res) => {
    const table = req.body;
    const width = table.x/100;
    const length = table.y/100;
    const height = (table.z - table.topThickness)/100;
    const topT = table.topThickness/100;
    const legT = table.legThickness/100;
    createTable(width, length, height, topT, legT)
      .then(() => exec('sh glb2usdz.sh'))
      .catch((err) => console.error(err));

    res.render('table-output', { table: req.body });
  });

router.route('/ar')
  .get((req, res) => {
    res.render('table-ar');
  });

module.exports = router;



async function createTable(width, length, height, topT, legT) {
  const { THREE, GLTFExporter } = await threeReady;
  const topColor = 0x000000;
  const legColor = 0x000000;

  const legPosX = (width - legT)/2;
  const legPosY = (length - legT)/2;

  const topGeo = new THREE.BoxGeometry(width, topT, length);
  const topMat = new THREE.MeshStandardMaterial( { color: topColor } );
  const top = new THREE.Mesh( topGeo, topMat );
  top.position.set(0, height + topT/2, 0);

  const legGeo = new THREE.BoxGeometry(legT, height, legT);
  const legMat = new THREE.MeshStandardMaterial( {color: legColor} );
  const legHeight = height/2;
  const leg1 = new THREE.Mesh(legGeo, legMat);
  const leg2 = new THREE.Mesh(legGeo, legMat);
  const leg3 = new THREE.Mesh(legGeo, legMat);
  const leg4 = new THREE.Mesh(legGeo, legMat);
  leg1.position.set(-legPosX, legHeight, legPosY);
  leg2.position.set(legPosX, legHeight, legPosY); 
  leg3.position.set(legPosX, legHeight, -legPosY);
  leg4.position.set(-legPosX, legHeight, -legPosY);

  const table = new THREE.Object3D();
  table.add(top,leg1,leg2,leg3,leg4);

  const exporter = new GLTFExporter();
  const gltf = await exporter.parseAsync(table, { binary: false });
  await fs.promises.writeFile('model.gltf', JSON.stringify(gltf));
  console.log('file saved!');

}