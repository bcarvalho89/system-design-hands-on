export default ({ms}: {ms: number}) => {
   const finalTime = Date.now() + ms;

    while(Date.now() < finalTime) {
    }
    
    return {
      ms
    }
};