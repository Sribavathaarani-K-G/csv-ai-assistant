import './App.css'
import { useState } from 'react'
import Chatbot from './Chatbot'
import CsvFile from './csvFile'

function App() {
  const [showChatbot, setShowChatbot] = useState(false);

  return (
    <>
      <CsvFile onDataLoaded={() => setShowChatbot(true)} />
      <Chatbot isVisible={showChatbot} />
    </>
  )
}

export default App