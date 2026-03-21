#!/usr/bin/env node
/**
 * VisionSpeak - Quick Test Script
 * Tests connectivity to both services and basic functionality
 */

const axios = require('axios');

const ML_SERVER_URL = process.env.ML_SERVER_URL || 'http://localhost:5000';
const APP_URL = 'http://localhost:3000';

async function testMLServer() {
  console.log('\n🔍 Testing ML Server...');
  try {
    const response = await axios.get(`${ML_SERVER_URL}/health`, {
      timeout: 5000
    });
    
    if (response.data.models_loaded) {
      console.log('✓ ML Server: OK (models loaded)');
      console.log(`  - Status: ${response.data.status}`);
      return true;
    } else {
      console.log('✗ ML Server: Models not loaded yet (may still be loading)');
      return false;
    }
  } catch (error) {
    console.log(`✗ ML Server: Not responding at ${ML_SERVER_URL}`);
    console.log(`  Error: ${error.message}`);
    return false;
  }
}

async function testTextAnalysis() {
  console.log('\n🔍 Testing Text Analysis...');
  try {
    const response = await axios.post(
      `${ML_SERVER_URL}/analyze`,
      { text: 'I am very happy about this!' },
      { timeout: 10000 }
    );
    
    console.log('✓ Text Analysis: OK');
    console.log(`  - Emotion: ${response.data.emotion}`);
    console.log(`  - Tone: ${response.data.tone.join(', ')}`);
    console.log(`  - Style: ${response.data.style}`);
    return true;
  } catch (error) {
    console.log(`✗ Text Analysis failed: ${error.message}`);
    return false;
  }
}

async function testNodeApp() {
  console.log('\n🔍 Testing Node.js App...');
  try {
    const response = await axios.get(APP_URL, {
      timeout: 5000
    });
    
    console.log('✓ Node.js App: OK');
    return true;
  } catch (error) {
    console.log(`✗ Node.js App: Not responding at ${APP_URL}`);
    console.log(`  Error: ${error.message}`);
    return false;
  }
}

async function main() {
  console.log('\n' + '='.repeat(60));
  console.log('VisionSpeak - Quick Service Test');
  console.log('='.repeat(60));
  
  const mlOk = await testMLServer();
  const textOk = mlOk ? await testTextAnalysis() : false;
  const nodeOk = await testNodeApp();
  
  console.log('\n' + '='.repeat(60));
  if (mlOk && nodeOk) {
    console.log('✅ All services are running!');
    console.log('\nYou can access VisionSpeak at: http://localhost:3000');
    console.log('ML API available at: http://localhost:5000');
  } else {
    console.log('⚠️  Some services are not running');
    if (!mlOk) {
      console.log('\n→ ML Server not responding');
      console.log('  Make sure to run: python ml_server.py (in separate terminal)');
    }
    if (!nodeOk) {
      console.log('\n→ Node.js app not responding');
      console.log('  Make sure to run: npm start (in separate terminal)');
    }
  }
  console.log('='.repeat(60) + '\n');
}

main().catch(console.error);
