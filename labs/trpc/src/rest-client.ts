interface User { id: number; name: string }

fetch('http://127.0.0.1:3000/users/1').then(async (data) => {
    const user = await data.json() as User;

    console.log(user.name);
})